package expo.modules.walkthuarcorepose

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Build
import android.os.SystemClock
import android.view.Surface
import android.view.View
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.google.ar.core.Anchor
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import expo.modules.walkthucamerahandoff.ArcoreTicket
import expo.modules.walkthucamerahandoff.CameraHandoff
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/** Optional local VIO source. No camera, service install or GL worker is created on mount. */
class ArcorePoseView(context: Context, appContext: AppContext) : ExpoView(context, appContext), DefaultLifecycleObserver {
  override val shouldUseAndroidLayout = true
  private val onPoseStatus by EventDispatcher<Map<String, Any?>>(coalescingKey = { 0.toShort() })
  private val onPose by EventDispatcher<Map<String, Any?>>()
  private val main = ContextCompat.getMainExecutor(context)
  private val closeWorker = Executors.newSingleThreadExecutor { task -> Thread(task, "walkthu-arcore-close") }
  private var enabled = false
  private var destroyed = false
  private var prepared = false
  private var installRequested = false
  private var owner: LifecycleOwner? = null
  @Volatile private var run: Run? = null
  private var closing = false
  private var statusPending = false
  private var latestStatus: Map<String, Any?>? = null
  private var lastStatusIdentity: List<String?>? = null
  private var statusOrdinal = 0L
  private val statusAck = PoseAck("status:${UUID.randomUUID()}")
  @Volatile private var maximumReferenceDistanceMetres = 8.0
  private var referenceLimitValid = true
  private var planeUpEvidenceEnabled = false
  private var initialized = false

  init { initialized = true }

  private class Run(val id: String, val ticket: ArcoreTicket, val session: Session, val serviceSnapshot: Map<String, Any?>, val planeUpEnabled: Boolean) {
    val clock = PoseClock()
    val ack = PoseAck(id)
    val stopScheduled = AtomicBoolean(false)
    val poseDispatchPending = AtomicBoolean(false)
    var surface: GLSurfaceView? = null
    var resumed = false
    @Volatile var retired = false
    @Volatile var referenceEpoch: String? = null
    var anchor: Anchor? = null
    var referenceWasTracking = false
    var updateOrdinal = 0L
    var skippedValidPoseUpdates = 0L
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    owner = appContext.currentActivity as? LifecycleOwner
    owner?.lifecycle?.addObserver(this)
  }
  override fun onDetachedFromWindow() {
    stop("view-detached")
    owner?.lifecycle?.removeObserver(this)
    owner = null
    super.onDetachedFromWindow()
  }
  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    if (initialized && !isShown) stop("view-hidden")
  }
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (initialized && visibility != View.VISIBLE) stop("window-hidden")
  }
  override fun onPause(owner: LifecycleOwner) { stop("activity-paused") }
  override fun onResume(owner: LifecycleOwner) {
    // Resumption never restores an old registration or starts a new camera session.
    status(if (closing) "closing" else "idle", "explicit-start-required")
  }
  fun setCaptureEnabled(value: Boolean) {
    enabled = value
    if (!value) { prepared = false; stop("disabled") }
  }
  fun setReferenceLimit(metres: Double) {
    if (!validReferenceLimit(metres)) {
      referenceLimitValid = false
      stop("invalid-reference-distance-limit")
    } else {
      if (metres != maximumReferenceDistanceMetres) stop("reference-distance-limit-changed")
      maximumReferenceDistanceMetres = metres
      referenceLimitValid = true
    }
  }
  fun setPlaneUpEvidence(value: Boolean) {
    if (planeUpEvidenceEnabled != value) stop("plane-up-mode-changed")
    planeUpEvidenceEnabled = value
  }
  fun dispose() {
    if (destroyed) return
    stop("view-destroyed")
    destroyed = true
    statusAck.retire()
    synchronized(this) { latestStatus = null }
    owner?.lifecycle?.removeObserver(this)
    owner = null
    closeWorker.shutdown() // Already queued close may finish; new work cannot accumulate.
  }

  fun prepareService(disclosureAcknowledged: Boolean): Map<String, Any?> {
    prepared = false
    if (!enabled || destroyed || closing || run != null || !isShown || windowVisibility != View.VISIBLE || !isAttachedToWindow)
      return result("unknown", "not-visible-idle-enabled")
    if (!disclosureAcknowledged) return result("unknown", "arcore-terms-disclosure-required")
    val activity = appContext.currentActivity ?: return result("unknown", "activity-missing")
    if (owner?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true)
      return result("unknown", "activity-not-resumed")
    return try {
      val availability = ArCoreApk.getInstance().checkAvailability(context)
      if (!availability.isSupported) return result(
        if (availability == ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE) "unsupported" else "unknown",
        availability.name,
      )
      // The consumer explicitly opted in. No service request occurs on mount/automatic resume.
      val installed = ArCoreApk.getInstance().requestInstall(
        activity, !installRequested,
        ArCoreApk.InstallBehavior.OPTIONAL, ArCoreApk.UserMessageType.APPLICATION,
      )
      if (installed == ArCoreApk.InstallStatus.INSTALL_REQUESTED) {
        installRequested = true
        result("unknown", "service-install-requested")
      } else {
        installRequested = false
        prepared = true
        result("prepared", "service-compatible-not-hardware-qualified")
      }
    } catch (failure: Exception) {
      installRequested = false
      result("unknown", failure.javaClass.simpleName)
    }
  }

  /** Kept fail-closed for old callers; an arbitrary string is not native camera proof. */
  fun start(exclusiveCameraLease: String): Map<String, Any?> = result("unknown", "native-broker-reservation-required")

  fun reserve(ownerScope: String, requestId: String): Map<String, Any?> {
    if (!enabled || destroyed || !prepared || !referenceLimitValid || run != null || closing)
      return result("unknown", "explicit-preparation-or-close-required")
    if (!isShown || windowVisibility != View.VISIBLE || !isAttachedToWindow)
      return result("unknown", "view-not-visible-attached")
    if (owner?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true)
      return result("unknown", "activity-not-resumed")
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
      return result("unknown", "consumer-camera-permission-required")
    val broker = CameraHandoff.core
    val ticket = broker.reserveArcore(ownerScope, requestId) ?: return result("unknown", "native-camera-ownership-unavailable")
    val epoch = UUID.randomUUID().toString()
    if (!broker.claimPreparation(ticket, epoch) {
      main.execute { if (run?.ticket === ticket) stop("broker-cancelled") }
    }) {
      broker.cancelReservation(ticket.reservationId)
      return result("unknown", "reservation-preparation-rejected")
    }
    var created: Session? = null
    try {
      val session = Session(context)
      created = session
      val current = Run(epoch, ticket, session, installedService(), planeUpEvidenceEnabled)
      run = current
      prepared = false
      if (!broker.allocated(ticket)) {
        stop("reservation-cancelled-during-construction")
        return result("unknown", "reservation-cancelled")
      }
      val config = Config(session).apply {
        updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
        planeFindingMode = if (current.planeUpEnabled) Config.PlaneFindingMode.HORIZONTAL else Config.PlaneFindingMode.DISABLED
        lightEstimationMode = Config.LightEstimationMode.DISABLED
        depthMode = Config.DepthMode.DISABLED
        cloudAnchorMode = Config.CloudAnchorMode.DISABLED
        geospatialMode = Config.GeospatialMode.DISABLED
        instantPlacementMode = Config.InstantPlacementMode.DISABLED
        focusMode = Config.FocusMode.AUTO
      }
      session.configure(config)
      if (!broker.bindArcoreCamera(ticket, session.cameraConfig.cameraId)) {
        stop("selected-logical-camera-or-reservation-mismatch")
        return result("unknown", "selected-logical-camera-or-reservation-mismatch")
      }
      val reservation = broker.reservation(ticket) ?: kotlin.run {
        stop("reservation-unavailable"); return result("unknown", "reservation-unavailable")
      }
      status("reserved", "native-selected-camera-bound-not-resumed", current)
      return mapOf("state" to "reserved", "reservation" to reservation)
    } catch (failure: Exception) {
      if (created == null) broker.confirmNeverAllocated(ticket) else stop("prepare-${failure.javaClass.simpleName}")
      return result("unknown", "prepare-${failure.javaClass.simpleName}")
    }
  }

  fun startReserved(reservationId: String): Map<String, Any?> {
    val current = run ?: return result("unknown", "native-reservation-missing")
    val broker = CameraHandoff.core
    if (current.ticket.reservationId != reservationId || broker.ticket(reservationId) !== current.ticket ||
      current.retired || current.resumed || destroyed || !enabled || !isShown || windowVisibility != View.VISIBLE ||
      owner?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true)
      return result("unknown", "reservation-owner-or-lifecycle-mismatch")
    return try {
      if (!broker.beginResume(current.ticket, current.id, current.session.cameraConfig.cameraId)) {
        stop("native-resume-admission-rejected")
        return result("unknown", "native-resume-admission-rejected")
      }
      current.session.resume()
      current.resumed = true
      // A synchronous native cancellation may have arrived while resume blocked MAIN.
      if (!broker.completedResume(current.ticket)) {
        stop("cancelled-during-native-resume")
        return result("unknown", "cancelled-during-native-resume")
      }
      val surface = GLSurfaceView(context).apply {
        setEGLContextClientVersion(2)
        preserveEGLContextOnPause = false
        setRenderer(Renderer(current))
        renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
      }
      current.surface = surface
      addView(surface, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
      surface.onResume()
      status("starting", "tracking-unknown", current)
      mapOf("state" to "started", "sessionEpoch" to current.id)
    } catch (failure: Exception) {
      stop("start-${failure.javaClass.simpleName}")
      result("unknown", "start-${failure.javaClass.simpleName}")
    }
  }

  fun acknowledgePose(token: String): Boolean = run?.takeUnless { it.retired }?.ack?.acknowledge(token) ?: false
  fun acknowledgeStatus(token: String): Boolean {
    val accepted = statusAck.acknowledge(token)
    if (accepted) dispatchStatus()
    return accepted
  }

  fun stop(reason: String): Map<String, Any?> {
    prepared = false
    val current = run ?: return result(if (closing) "closing" else "idle", reason)
    // Retire dispatch/ACK first. Wait for the GL update to finish before pausing/closing SDK.
    current.retired = true
    current.ack.retire()
    run = null
    closing = true
    CameraHandoff.core.cancelReservation(current.ticket.reservationId)
    try {
      current.surface?.onPause()
      current.surface?.let { removeView(it) }
      if (current.resumed) current.session.pause()
    } catch (failure: Exception) {
      // Do not race close with an unconfirmed live GL update or falsely release the camera.
      CameraHandoff.core.failArcoreClose(current.ticket)
      return result("unknown", "pause-failed-lease-retained-${failure.javaClass.simpleName}", current)
    }
    closeWorker.execute {
      try {
        current.session.close()
        check(CameraHandoff.core.confirmArcoreClosed(current.ticket, current.id))
        main.execute { closing = false; status("idle", "camera-lease-released") }
      } catch (_: Exception) {
        CameraHandoff.core.failArcoreClose(current.ticket)
        main.execute { status("unknown", "session-close-failed-lease-retained") }
      }
    }
    return result("closing", reason, current)
  }

  private fun result(state: String, reason: String, current: Run? = run): Map<String, Any?> {
    status(state, reason, current)
    return mapOf("state" to state, "reason" to reason, "sessionEpoch" to current?.id, "cameraLeaseState" to
      (current?.let { CameraHandoff.core.inspect(it.ticket.reservationId) } ?: if (closing) "closing" else "unknown"))
  }

  private fun status(state: String, reason: String, current: Run? = run) {
    synchronized(this) {
      if (destroyed) return
      val identity = listOf(state, reason, current?.id, current?.referenceEpoch)
      if (identity == lastStatusIdentity) return
      lastStatusIdentity = identity
      if (statusOrdinal == Long.MAX_VALUE) return
      statusOrdinal += 1
      latestStatus = mapOf(
        "schema" to "walkthu-arcore-status-v1", "ordinal" to statusOrdinal.toString(),
        "state" to state, "reason" to reason, "sessionEpoch" to current?.id, "reservationId" to current?.ticket?.reservationId,
        "referenceEpoch" to current?.referenceEpoch, "receiptElapsedRealtimeNs" to SystemClock.elapsedRealtimeNanos().toString(),
        "hardwareQualified" to false, "estimatorAdmission" to false,
        "positionState" to "unknown",
      )
    }
    dispatchStatus()
  }

  private fun dispatchStatus() {
    val token = synchronized(this) {
      if (destroyed || statusPending || latestStatus == null) return
      val offered = statusAck.offer() ?: return
      statusPending = true
      offered
    }
    main.execute {
      val next = synchronized(this) {
        statusPending = false
        latestStatus?.plus("ackToken" to token).also { latestStatus = null }
      }
      if (!destroyed && next != null && statusAck.markPublished(token)) onPoseStatus(next)
      else statusAck.withdrawUnpublished(token)
    }
  }

  private fun fail(current: Run, reason: String) {
    if (current.stopScheduled.compareAndSet(false, true)) {
      main.execute { if (run === current && !current.retired) stop(reason) }
    }
  }

  private inner class Renderer(private val current: Run) : GLSurfaceView.Renderer {
    private var texture = 0
    private var width = 1
    private var height = 1
    private fun invalidateReference() {
      current.referenceEpoch = null
      current.referenceWasTracking = false
      current.anchor?.detach()
      current.anchor = null
    }
    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
      if (current.retired) return
      try {
        invalidateReference()
        val names = IntArray(1)
        GLES20.glGenTextures(1, names, 0)
        texture = names[0]
        check(texture != 0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        current.session.setCameraTextureNames(names)
      } catch (failure: Exception) { fail(current, "gl-${failure.javaClass.simpleName}") }
    }
    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
      this.width = width.coerceAtLeast(1); this.height = height.coerceAtLeast(1)
      GLES20.glViewport(0, 0, width, height)
    }
    override fun onDrawFrame(gl: GL10?) {
      GLES20.glClearColor(0.05f, 0.05f, 0.05f, 1f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
      if (current.retired || current.stopScheduled.get() || texture == 0) return
      try {
        // Physical camera pose below is independent of this display-only orientation.
        current.session.setDisplayGeometry(Surface.ROTATION_0, width, height)
        val frame = current.session.update()
        val receipt = SystemClock.elapsedRealtimeNanos()
        val camera = frame.camera
        val tracking = camera.trackingState
        if (tracking != TrackingState.TRACKING) {
          invalidateReference()
          status("tracking-unavailable", camera.trackingFailureReason.name, current)
        } else if (current.anchor?.trackingState != TrackingState.TRACKING && current.referenceWasTracking) {
          invalidateReference()
          status("tracking-unavailable", "reference-anchor-not-tracking", current)
        }
        val stamp = frame.timestamp
        when (current.clock.accept(stamp)) {
          "clock-rollback", "clock-sealed" -> { invalidateReference(); fail(current, "source-clock-rollback"); return }
          "duplicate", "not-yet-captured" -> return
        }
        if (tracking != TrackingState.TRACKING) return
        val cameraPose = camera.pose
        if (!validPose(cameraPose.translation, cameraPose.rotationQuaternion)) {
          invalidateReference(); fail(current, "nonfinite-or-invalid-camera-pose"); return
        }
        if (current.anchor == null) {
          val t = cameraPose.translation
          current.anchor = current.session.createAnchor(Pose(t, floatArrayOf(0f, 0f, 0f, 1f)))
          current.referenceEpoch = UUID.randomUUID().toString()
        }
        val anchor = current.anchor ?: return
        if (anchor.trackingState != TrackingState.TRACKING) {
          status("tracking-unavailable", "reference-anchor-initializing", current)
          return
        }
        val anchorPose = anchor.pose
        val relative = anchorPose.inverse().compose(cameraPose)
        if (listOf(cameraPose, anchorPose, relative).any { !validPose(it.translation, it.rotationQuaternion) }) {
          invalidateReference(); fail(current, "nonfinite-or-invalid-pose"); return
        }
        current.referenceWasTracking = true
        val referenceDistance = kotlin.math.sqrt(relative.translation.sumOf { it.toDouble() * it.toDouble() })
        if (!withinReferenceLimit(relative.translation, maximumReferenceDistanceMetres)) {
          invalidateReference(); fail(current, "reference-engineering-distance-exceeded"); return
        }
        if (current.updateOrdinal == Long.MAX_VALUE) { fail(current, "ordinal-exhausted"); return }
        current.updateOrdinal += 1
        val reference = current.referenceEpoch ?: return
        if (!current.poseDispatchPending.compareAndSet(false, true)) { skippedPose(); return }
        val token = current.ack.offer() ?: kotlin.run {
          current.poseDispatchPending.set(false); skippedPose(); return
        }
        val packet = mapOf(
          "schema" to "walkthu-arcore-pose-v1", "ackToken" to token,
          "sessionEpoch" to current.id, "reservationId" to current.ticket.reservationId, "referenceEpoch" to reference,
          "sameFrameWorldScope" to "${current.id}:update:${current.updateOrdinal}",
          "validTrackedUpdateOrdinal" to current.updateOrdinal.toString(),
          "transportSkippedValidPoseUpdates" to current.skippedValidPoseUpdates.toString(),
          "sourceTimestampNs" to stamp.toString(), "sourceClock" to "arcore-frame-api-undefined-timebase",
          "androidCameraTimestampNs" to frame.androidCameraTimestamp.toString(),
          "receiptElapsedRealtimeNs" to receipt.toString(), "clockMapping" to null, "clockErrorNs" to null,
          "poseTimeMeaning" to "center-of-exposure-center-image-row", "poseVsFrameTimestampOffsetNs" to null,
          "trackingState" to tracking.name, "trackingFailureReason" to camera.trackingFailureReason.name,
          "anchorTrackingState" to anchor.trackingState.name,
          "worldFromCamera" to poseData(cameraPose), "worldFromReferenceAnchor" to poseData(anchorPose),
          "referenceAnchorFromCamera" to poseData(relative),
          "androidSensorPose" to androidSensorPose(frame, anchorPose),
          "sdkPlaneUpEvidence" to planeUpEvidence(frame, anchorPose),
          "referenceAnchorDistanceMetres" to referenceDistance,
          "maximumReferenceDistanceMetres" to maximumReferenceDistanceMetres,
          "referenceWithin8mGuidance" to true, "geometricAccuracyBoundMetres" to null,
          "frameConvention" to "right-handed-camera-X-right-Y-up-minus-Z-forward",
          "units" to "api-metres", "referenceAxes" to "ARCore-world-axes-at-reference-creation",
          "poseScalarEncoding" to "native-float32-values-losslessly-widened-to-json-number",
          "physicalUp" to null, "cameraToImu" to null, "walkingHeading" to null, "floor" to null,
          "apiReportedGravityUp" to null,
          "worldPositiveY" to listOf(0.0, 1.0, 0.0),
          "worldPositiveYGravityAlignment" to "not-established-by-read-primary-contract",
          "referenceAnchorPositiveYInSameFrameWorld" to anchorPose.rotateVector(floatArrayOf(0f, 1f, 0f)).map { it.toDouble() },
          "sameFrameWorldPositiveYInReferenceAnchor" to anchorPose.inverse().rotateVector(floatArrayOf(0f, 1f, 0f)).map { it.toDouble() },
          "nativeWorldRevision" to null, "nativeBuildIdentity" to null,
          "declaredClientArtifact" to "com.google.ar:core:1.57.0", "installedServiceAtSessionCreation" to current.serviceSnapshot,
          "signalCorrelationGroup" to "ARCore-internal-camera-IMU-fusion",
          "quality" to "conditional-native-platform-source", "hardwareQualified" to false, "estimatorAdmission" to false,
        )
        main.execute {
          current.poseDispatchPending.set(false)
          if (!destroyed && run === current && !current.retired && !current.stopScheduled.get() && current.referenceEpoch == reference) {
            if (current.ack.markPublished(token)) onPose(packet)
          } else current.ack.withdrawUnpublished(token)
        }
      } catch (failure: Exception) { fail(current, "update-${failure.javaClass.simpleName}") }
    }
    private fun skippedPose() {
      if (current.skippedValidPoseUpdates == Long.MAX_VALUE) fail(current, "transport-counter-exhausted")
      else current.skippedValidPoseUpdates += 1
    }
    private fun androidSensorPose(frame: Frame, anchor: Pose): Map<String, Any?> = try {
      val pose = frame.androidSensorPose
      val relative = anchor.inverse().compose(pose)
      if (!validPose(pose.translation, pose.rotationQuaternion) || !validPose(relative.translation, relative.rotationQuaternion))
        mapOf("state" to "unknown", "reason" to "invalid-android-sensor-pose")
      else mapOf(
        "state" to "conditional-api-pose", "worldFromAndroidSensor" to poseData(pose),
        "referenceAnchorFromAndroidSensor" to poseData(relative),
        "axes" to "Android-native-sensor-coordinate-system-unaffected-by-display-rotation",
        "streamedImuFrameBinding" to null, "streamedImuClockMapping" to null,
      )
    } catch (failure: Exception) { mapOf("state" to "unknown", "reason" to failure.javaClass.simpleName) }

    private fun planeUpEvidence(frame: Frame, anchor: Pose): Map<String, Any?> {
      if (!current.planeUpEnabled) return mapOf("state" to "unknown", "reason" to "disabled")
      return try {
        val normals = ArrayList<FloatArray>(8)
        val evidence = ArrayList<Map<String, Any?>>(8)
        var visited = 0
        var incomplete = false
        // Updated-only is deliberate: no stale normal is carried into a later frame.
        val iterator = frame.getUpdatedTrackables(Plane::class.java).iterator()
        while (iterator.hasNext()) {
          if (visited == 32) { incomplete = true; break }
          val plane = iterator.next()
          visited += 1
          if (plane.type != Plane.Type.HORIZONTAL_UPWARD_FACING || plane.subsumedBy != null) continue
          if (plane.trackingState != TrackingState.TRACKING) { incomplete = true; continue }
          if (evidence.size == 8) { incomplete = true; break }
          val pose = plane.centerPose
          if (!validPose(pose.translation, pose.rotationQuaternion)) { incomplete = true; continue }
          val normal = pose.rotateVector(floatArrayOf(0f, 1f, 0f))
          val local = anchor.inverse().rotateVector(normal)
          normals.add(local)
          evidence.add(mapOf(
            "opaqueSameUpdateId" to "${current.id}:update:${current.updateOrdinal}:plane:$visited",
            "type" to plane.type.name, "trackingState" to plane.trackingState.name,
            "centerPoseQuaternionXyzw" to pose.rotationQuaternion.map { it.toDouble() },
            "sameFrameWorldNormal" to normal.map { it.toDouble() },
            "referenceAnchorNormal" to local.map { it.toDouble() },
          ))
        }
        val candidate = consistentUpNormal(normals, incomplete)
        mapOf(
          "state" to if (candidate == null) "unknown" else "conditional-sdk-upward-plane-normal",
          "scope" to "this-frame-updated-trackables-only", "visited" to visited, "incomplete" to incomplete,
          "planes" to evidence, "referenceAnchorUpCandidate" to candidate?.map { it.toDouble() },
          "agreementGateDegrees" to 1.0, "physicalGravityAccuracy" to null,
          "floor" to null, "height" to null, "walkingHeading" to null,
        )
      } catch (failure: Exception) { mapOf("state" to "unknown", "reason" to failure.javaClass.simpleName) }
    }
  }

  private fun poseData(pose: Pose): Map<String, Any> = mapOf(
    "translation" to pose.translation.map { it.toDouble() }, "quaternionXyzw" to pose.rotationQuaternion.map { it.toDouble() },
  )
  @Suppress("DEPRECATION")
  private fun installedService(): Map<String, Any?> = try {
    val info = context.packageManager.getPackageInfo("com.google.ar.core", 0)
    mapOf("package" to "com.google.ar.core", "versionName" to info.versionName,
      "versionCode" to (if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()).toString(),
      "qualification" to "installed-package-metadata-not-loaded-native-build-proof")
  } catch (_: Exception) { mapOf("versionName" to null, "versionCode" to null, "qualification" to "unknown") }
}
