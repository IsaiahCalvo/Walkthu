package expo.modules.walkthuindoorcapture

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorEventCallback
import android.hardware.SensorAdditionalInfo
import android.hardware.SensorManager
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureFailure
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Base64
import android.util.Size
import android.view.View
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.Observer
import expo.modules.walkthucamerahandoff.CameraHandoff
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.UUID
import java.util.concurrent.Executor
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean

/** Optional native-build source. Never mounted alongside another camera view. */
@Suppress("DEPRECATION")
class IndoorCaptureView(context: Context, appContext: AppContext) : ExpoView(context, appContext), DefaultLifecycleObserver {
  override val shouldUseAndroidLayout = true
  private val onCaptureStatus by EventDispatcher<Map<String, Any?>>()
  private val onFrame by EventDispatcher<Map<String, Any?>>()
  private val onImu by EventDispatcher<Map<String, Any?>>()
  private val onAuxiliary by EventDispatcher<Map<String, Any?>>()
  private val main = ContextCompat.getMainExecutor(context)
  private val previewView = PreviewView(context)
  private val generations = Generation()
  private val outputSettings = CaptureOutputSettings()
  private val desired get() = outputSettings.active
  private var destroyed = false
  private var initialized = false
  private var owner: LifecycleOwner? = null
  @Volatile private var current: Session? = null
  @Volatile var pixelsEnabled = false

  private class SensorSlot(val sensor: Sensor, val id: String, val requestedPeriodUs: Int) {
    val clock = SourceClock()
    val additional = AdditionalInfoFrames()
    @Volatile var registrationState = "unknown"
    var observationState = "unknown"
    var failureReported = false
    var lastVector: List<Double>? = null
    var lastTimestampNs: String? = null
  }
  private class Session(val ticket: Long, val outputProfile: CaptureOutputProfile) {
    val key = UUID.randomUUID().toString()
    val thread = HandlerThread("walkthu-indoor-capture").apply { start() }
    val worker = Handler(thread.looper)
    val executor = Executor { task -> if (!worker.post(task)) throw RejectedExecutionException("capture-worker-stopped") }
    @Volatile var closed = false
    @Volatile var failurePending = false
    val frameDispatchPending = AtomicBoolean(false)
    var frameDispatchDropped = 0L
    var provider: ProcessCameraProvider? = null
    var preview: Preview? = null
    var analysis: ImageAnalysis? = null
    var sensorManager: SensorManager? = null
    var listener: SensorEventListener? = null
    var join = TimestampJoin()
    val resultMailbox = Mailbox<ResultMetadata>()
    val imageClock = SourceClock()
    val accelClock = SourceClock()
    val gyroClock = SourceClock()
    val observations = ObservationCounter()
    val sensorRegistrationEpoch = "$key:sensor-registrations"
    val sensorSlots = java.util.concurrent.ConcurrentHashMap<Int, SensorSlot>()
    var sensorIdentityDrops = 0L
    var additionalInfoDrops = 0L
    val auxAck = AckWindow("$key:auxiliary")
    val auxBatch = ArrayList<Map<String, Any?>>(32)
    var auxDropped = 0L
    var lastAuxDispatch = 0L
    // Recording-local aliases preserve actual Camera2 identity equality without exporting device IDs.
    private val cameraTokens = HashMap<String, String>()
    @Synchronized fun cameraToken(id: String): String? {
      if (id.isBlank() || id.length > 256) return null
      cameraTokens[id]?.let { return it }
      if (cameraTokens.size >= 64) return null
      return cameraTokens.getOrPut(id) { "$key:camera:${cameraTokens.size}" }
    }
    @Volatile var factoryCameraIdentity: Map<String, Any?>? = null
    @Volatile var rawCameraCharacteristics: Map<String, Any?>? = null
    var geometry: ImageGeometry? = null
    var projectionMetadataKey: Map<String, Any?>? = null
    @Volatile var geometryEpoch = 0L
    val frameAck = AckWindow("$key:frame-transport")
    val imuAck = AckWindow("$key:imu")
    val imuBatch = RetainedImuBatch<Map<String, Any?>>(imuAck)
    var physicalCamera: String? = null
    @Volatile var timestampSource = "unknown"
    var physicalCameraSeen = false
    var cameraInfo: androidx.camera.core.CameraInfo? = null
    var cameraObserver: Observer<CameraState>? = null
    var cameraParticipation: CameraCloseParticipation? = null
    var closeTimeout: Runnable? = null
  }

  // Prevent two copies of this module from claiming the camera. Other camera modules are not covered.
  private companion object {
    var lease: IndoorCaptureView? = null
    @Synchronized fun acquire(view: IndoorCaptureView): Boolean {
      if (lease != null && lease !== view) return false
      lease = view
      return true
    }
    @Synchronized fun release(view: IndoorCaptureView) { if (lease === view) lease = null }
  }

  init {
    addView(previewView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    initialized = true
  }

  fun setActive(active: Boolean) {
    outputSettings.setActive(active)
  }
  fun setOutputProfile(profile: String?) { outputSettings.setProfile(profile) }
  fun didUpdateProps() {
    val reason = outputSettings.commit(current != null)
    if (reason != null) { halt("failed", reason); return }
    if (desired) begin() else halt("off", "explicit-stop")
  }
  fun acknowledgeFrame(token: String) = current?.frameAck?.acknowledge(token) ?: false
  fun acknowledgeImu(token: String) = current?.imuAck?.acknowledge(token) ?: false
  fun acknowledgeAuxiliary(token: String) = current?.auxAck?.acknowledge(token) ?: false
  /** View AsyncFunctions are dispatched on MAIN by the pinned Expo55 view builder. */
  fun readElapsedRealtimeClock(): Map<String, Any?> {
    val session = current
    return readNativeClock(session?.key, { session != null && live(session) }, { SystemClock.elapsedRealtimeNanos() })
  }
  fun dispose() {
    destroyed = true
    outputSettings.setActive(false)
    halt("off", "view-disposed")
    owner?.lifecycle?.removeObserver(this)
    owner = null
  }
  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    owner = appContext.currentActivity as? LifecycleOwner
    owner?.lifecycle?.addObserver(this)
    if (desired) begin()
  }
  override fun onDetachedFromWindow() {
    halt("suspended", "view-detached")
    owner?.lifecycle?.removeObserver(this)
    owner = null
    super.onDetachedFromWindow()
  }
  override fun onPause(owner: LifecycleOwner) { halt("suspended", "activity-paused") }
  override fun onResume(owner: LifecycleOwner) { if (desired) begin() }
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (!initialized) return
    if (visibility != View.VISIBLE) halt("suspended", "window-hidden") else if (desired) begin()
  }
  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    if (!initialized) return
    if (!isShown) halt("suspended", "view-hidden") else if (desired) begin()
  }

  private fun status(state: String, reason: String, session: Session? = current, extra: Map<String, Any?> = emptyMap()) {
    onCaptureStatus(mapOf(
      "protocol" to "walkthu-android-capture-v1", "state" to state, "reason" to reason,
      "sessionEpoch" to session?.key, "receiptElapsedRealtimeNs" to SystemClock.elapsedRealtimeNanos().toString(),
      "nativeBuildIdentity" to null, "metricPose" to null, "walkingHeadingRad" to null,
      "acquisitionQualification" to "unknown", "backendCalibrationEligible" to false
    ) + extra)
  }
  private fun live(session: Session) = current === session && !session.closed && !session.failurePending && generations.owns(session.ticket)
  private fun fail(session: Session, reason: String) {
    synchronized(session) {
      if (current !== session || session.closed || session.failurePending) return
      session.failurePending = true
    }
    main.execute { if (current === session && !session.closed) halt("failed", reason) }
  }

  @android.annotation.SuppressLint("MissingPermission", "UnsafeOptInUsageError")
  private fun begin() {
    if (destroyed || current != null || !desired || !isAttachedToWindow || !isShown || windowVisibility != View.VISIBLE) return
    val lifecycleOwner = owner ?: run { status("unsupported", "lifecycle-owner-missing"); return }
    if (!lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      // checkSelfPermission does not distinguish never-requested from an explicit user refusal.
      status("permission-required", "camera-permission-not-granted"); return
    }
    if (!acquire(this)) { status("failed", "module-camera-lease-busy"); return }
    val session = try { Session(generations.advance(), outputSettings.profile) } catch (_: Exception) {
      release(this); status("failed", "capture-worker-start-failed"); return
    }
    current = session
    session.cameraParticipation = CameraCloseParticipation.acquire(CameraHandoff.core, session.key)
    if (session.cameraParticipation == null) { halt("failed", "native-camera-owner-busy"); return }
    status("warming", "camera-provider-pending", session)
    val future = try { ProcessCameraProvider.getInstance(context) } catch (_: Exception) {
      halt("failed", "camera-provider-unavailable"); return
    }
    future.addListener({
      if (!live(session)) return@addListener
      try {
        val provider = future.get()
        session.provider = provider
        val resolution = ResolutionSelector.Builder().setResolutionStrategy(
          ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
        ).build()
        val preview = Preview.Builder().setResolutionSelector(resolution).build()
        session.preview = preview
        preview.setSurfaceProvider(previewView.surfaceProvider)
        val builder = ImageAnalysis.Builder().setResolutionSelector(resolution)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
          .setOutputImageRotationEnabled(false) // rotationDegrees is presentation metadata; copyGray is unrotated.
        Camera2Interop.Extender(builder).setSessionCaptureCallback(object : CameraCaptureSession.CaptureCallback() {
          override fun onCaptureFailed(cameraSession: CameraCaptureSession, request: CaptureRequest, failure: CaptureFailure) {
            fail(session, "camera-capture-failed")
          }
          override fun onCaptureCompleted(cameraSession: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
            if (!live(session)) return
            val stamp: Long
            val fields: Map<String, Any?>
            val physical: String?
            try {
              stamp = result.get(CaptureResult.SENSOR_TIMESTAMP) ?: return
              val resultCameraToken = session.cameraToken(cameraSession.device.id)
              fields = captureFields(result) + mapOf("sessionDeviceCameraToken" to resultCameraToken)
              physical = if (android.os.Build.VERSION.SDK_INT >= 28) result.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID) else null
            } catch (_: Exception) {
              fail(session, "capture-result-unreadable")
              return
            }
            val offered = session.resultMailbox.offer(ResultMetadata(stamp, result.frameNumber, fields, physical))
            if (offered.schedule) scheduleResultDrain(session)
          }
        })
        val analysis = builder.build()
        session.analysis = analysis
        analysis.setAnalyzer(session.executor) { image -> analyze(session, image) }
        // Only our own use cases are bound/unbound. No unbindAll and no shared camera session assumption.
        val participation = session.cameraParticipation ?: error("native-camera-owner-missing")
        if (!participation.beginBind()) error("native-camera-bind-attempt-rejected")
        val camera = provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
        session.cameraInfo = camera.cameraInfo
        val actualId = Camera2CameraInfo.from(camera.cameraInfo).cameraId
        if (!participation.bind(actualId, "${session.key}:camera-binding")) error("native-camera-binding-rejected")
        var opened = false
        val observer = Observer<CameraState> { state ->
          // This observer outlives the active capture generation and lifecycle owner.
          // Only the matching broker request can turn a real CLOSED into release.
          if (participation.observe(state.type.name)) retireCloseObserver(session)
          if (live(session)) {
            if (state.type == CameraState.Type.OPEN) opened = true
            if (state.error != null || (opened && (state.type == CameraState.Type.CLOSED || state.type == CameraState.Type.CLOSING))) {
              halt("failed", "camera-state-unavailable")
            }
          }
        }
        session.cameraObserver = observer
        camera.cameraInfo.cameraState.observeForever(observer)
        if (!live(session)) return@addListener
        session.timestampSource = try {
          when (Camera2CameraInfo.from(camera.cameraInfo).getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE)) {
            CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME -> "api-reported-realtime"
            else -> "unknown"
          }
        } catch (_: Exception) { "unknown" }
        session.rawCameraCharacteristics = cameraCharacteristics(camera.cameraInfo)
        session.factoryCameraIdentity = singleCameraIdentity(session, camera.cameraInfo)
        startImu(session)
        status("capturing-candidates", "camera-bound-calibration-unknown", session,
          mapOf("cameraBindingEvidence" to session.factoryCameraIdentity))
      } catch (_: Exception) { if (live(session)) halt("failed", "camera-bind-failed") }
    }, main)
  }

  // Snapshot only at actual bind. Missing capabilities are unknown, never an implicit single camera.
  private fun singleCameraIdentity(session: Session, info: androidx.camera.core.CameraInfo): Map<String, Any?>? = try {
    val camera = Camera2CameraInfo.from(info)
    val token = session.cameraToken(camera.cameraId)
    val characteristics = session.rawCameraCharacteristics ?: error("camera-characteristics-unavailable")
    mapOf("protocol" to "walkthu-single-camera-identity/v1", "sessionEpoch" to session.key,
      "cameraBindingEpoch" to "${session.key}:camera-binding", "androidApi" to android.os.Build.VERSION.SDK_INT,
      "boundCameraToken" to token, "characteristicsCameraToken" to token, "poseReferenceCameraToken" to token,
      "availableCapabilitiesRaw" to characteristics["availableCapabilitiesRaw"],
      "characteristicsReadBeforeElapsedRealtimeNs" to characteristics["readBeforeElapsedRealtimeNs"],
      "characteristicsReadAfterElapsedRealtimeNs" to characteristics["readAfterElapsedRealtimeNs"],
      "lensPoseReferenceRaw" to characteristics["lensPoseReferenceRaw"],
      "lensPoseReferenceSource" to characteristics["lensPoseReferenceSource"],
      "characteristicsSource" to "Camera2CameraInfo.getCameraCharacteristic",
      "resultSource" to "CameraCaptureSession.device.id+TotalCaptureResult")
  } catch (_: Exception) { null }

  private fun cameraCharacteristics(info: androidx.camera.core.CameraInfo): Map<String, Any?>? = try {
    val before = SystemClock.elapsedRealtimeNanos()
    val camera = Camera2CameraInfo.from(info)
    val capabilities = try {
      camera.getCameraCharacteristic(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES)
        ?.takeIf { it.size in 1..64 }?.toList()
    } catch (_: Exception) { null } // Optional factory evidence cannot erase existing calibration fields.
    fun rect(value: android.graphics.Rect?) = value?.let { listOf(it.left, it.top, it.right, it.bottom) }
    val fields = mapOf(
      "source" to "Camera2CameraInfo.getCameraCharacteristic-at-logical-camera-bind",
      "scope" to "logical-camera-info;physical-lens-characteristics-binding-unknown",
      "activeArrayRect" to rect(camera.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)),
      "preCorrectionActiveArrayRect" to rect(camera.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE)),
      "timestampSourceRaw" to camera.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE),
      "sensorOrientationDegreesRaw" to camera.getCameraCharacteristic(CameraCharacteristics.SENSOR_ORIENTATION),
      "lensFacingRaw" to camera.getCameraCharacteristic(CameraCharacteristics.LENS_FACING),
      // This query shares the actual metadata read bracket with the pose-reference query below.
      "availableCapabilitiesRaw" to capabilities,
      // LENS_POSE_REFERENCE is a characteristics key, NOT a per-frame CaptureResult key.
      "lensPoseReferenceRaw" to if (android.os.Build.VERSION.SDK_INT >= 28) camera.getCameraCharacteristic(CameraCharacteristics.LENS_POSE_REFERENCE) else null,
      "lensPoseReferenceSource" to "CameraCharacteristics.LENS_POSE_REFERENCE",
      "physicalCharacteristicsMatch" to null
    )
    val after = SystemClock.elapsedRealtimeNanos()
    require(before >= 0 && after >= before)
    fields + mapOf("readBeforeElapsedRealtimeNs" to before.toString(), "readAfterElapsedRealtimeNs" to after.toString(),
      "readClockSemantics" to "native-processing-bracket-not-acquisition")
  } catch (_: Exception) { null }

  private fun captureFields(result: TotalCaptureResult): Map<String, Any?> {
    fun values(input: FloatArray?, length: Int): List<Double>? = input?.takeIf { it.size == length && it.all { value -> value.isFinite() } }?.map { it.toDouble() }
    return mapOf(
      "sensorTimestampNs" to result.get(CaptureResult.SENSOR_TIMESTAMP)?.toString(),
      "exposureDurationNs" to result.get(CaptureResult.SENSOR_EXPOSURE_TIME)?.takeIf { it >= 0 }?.toString(),
      "rollingShutterSkewNs" to result.get(CaptureResult.SENSOR_ROLLING_SHUTTER_SKEW)?.takeIf { it >= 0 }?.toString(),
      "androidLensIntrinsicCalibration" to values(result.get(CaptureResult.LENS_INTRINSIC_CALIBRATION), 5),
      "androidLensDistortion" to if (android.os.Build.VERSION.SDK_INT >= 28) values(result.get(CaptureResult.LENS_DISTORTION), 5) else null,
      "cropRegion" to result.get(CaptureResult.SCALER_CROP_REGION)?.let { listOf(it.left, it.top, it.right, it.bottom) },
      "poseRotationXyzw" to values(result.get(CaptureResult.LENS_POSE_ROTATION), 4),
      "poseTranslationMetersDeviceAxes" to values(result.get(CaptureResult.LENS_POSE_TRANSLATION), 3),
      "poseSource" to "capture-result",
      "poseReference" to null, // Kept separately in characteristics with its actual source label.
      "distortionCorrectionModeRaw" to if (android.os.Build.VERSION.SDK_INT >= 28) result.get(CaptureResult.DISTORTION_CORRECTION_MODE) else null,
      "sensorPixelModeRaw" to if (android.os.Build.VERSION.SDK_INT >= 31) result.get(CaptureResult.SENSOR_PIXEL_MODE) else null,
      "zoomRatioRaw" to if (android.os.Build.VERSION.SDK_INT >= 30) result.get(CaptureResult.CONTROL_ZOOM_RATIO)?.takeIf { it.isFinite() }?.toDouble() else null,
      "rotateAndCropModeRaw" to if (android.os.Build.VERSION.SDK_INT >= 31) result.get(CaptureResult.SCALER_ROTATE_AND_CROP) else null,
      "videoStabilizationModeRaw" to result.get(CaptureResult.CONTROL_VIDEO_STABILIZATION_MODE),
      "opticalStabilizationModeRaw" to result.get(CaptureResult.LENS_OPTICAL_STABILIZATION_MODE),
      "extensionModeRaw" to null, "extensionRequestedByModule" to false,
      "modeInterpretation" to "raw-native-integer-constants;no-inferred-defaults",
      "interpretation" to "raw-android-camera2-fields-not-transformed-video-calibration"
    )
  }

  private fun nextObservation(session: Session): Long? = session.observations.next().also {
    if (it == null) fail(session, "software-observation-counter-exhausted")
  }

  private fun sensorMetadata(session: Session): Map<String, Any?> = mapOf(
    "registrationEpoch" to session.sensorRegistrationEpoch,
    "sensors" to session.sensorSlots.toSortedMap().values.map { slot ->
      val frames = slot.additional.snapshot()
      mapOf(
        "registrationId" to slot.id, "registrationEpoch" to session.sensorRegistrationEpoch,
        "registered" to when (slot.registrationState) { "requested" -> true; "failed" -> false; else -> null }, "registrationState" to slot.registrationState,
        "observationState" to slot.observationState,
        "typeRaw" to slot.sensor.type, "id" to null, "name" to null, "vendor" to null, "stringType" to null, "version" to null,
        "wakeUp" to slot.sensor.isWakeUpSensor, "dynamic" to slot.sensor.isDynamicSensor,
        "composite" to null, "physicalSourceEvidence" to null,
        "vectorFrame" to if (slot.sensor.type == Sensor.TYPE_PRESSURE) "scalar-pressure" else "android-sensor-device",
        "clockFamily" to "android-elapsed-realtime-ns", "additionalInfoSupported" to slot.sensor.isAdditionalInfoSupported,
        "requestedPeriodUs" to slot.requestedPeriodUs, "observedCadence" to null,
        "lastVector" to slot.lastVector, "lastVectorTimestampNs" to slot.lastTimestampNs,
        "additionalInfo" to frames?.map { frame -> mapOf(
          "type" to frame.type, "serial" to frame.serial, "callbackOrdinal" to frame.callbackOrdinal,
          "receiptElapsedRealtimeNs" to frame.receiptElapsedRealtimeNs.toString(),
          "floatValues" to frame.floatValues, "intValues" to frame.intValues, "acquisitionTimestampNs" to null
        ) },
        "additionalInfoCompleteness" to if (frames == null) "unknown-or-incomplete" else "complete-bounded-api-frame-set",
        "additionalInfoDroppedFrames" to slot.additional.dropped.toString(),
        "placement" to null, "placementInterpretation" to "raw-additional-info-only;no-axis-rotation-or-origin-binding"
      )
    },
    "droppedMismatchedSensorCallbacks" to session.sensorIdentityDrops.toString(),
    "droppedAdditionalInfoCallbacks" to session.additionalInfoDrops.toString(),
    "auxiliaryDroppedSamples" to session.auxDropped.toString(),
    "auxiliaryDroppedBatchesForUnacknowledged" to session.auxAck.dropped.toString(),
    "primaryGyroscopeBinding" to null, "cameraImuExtrinsics" to null, "acquisitionQualification" to "unknown"
  )

  private fun scheduleResultDrain(session: Session) {
    if (!session.worker.post {
      if (!live(session)) { session.resultMailbox.close(); return@post }
      repeat(32) {
        val metadata = session.resultMailbox.take() ?: return@repeat
        if (!session.join.offer(metadata) && session.join.invalid) {
          fail(session, "capture-result-clock-conflict")
        }
      }
      if (session.resultMailbox.finishDrain()) scheduleResultDrain(session)
    }) {
      session.resultMailbox.close()
      fail(session, "capture-worker-unavailable")
    }
  }

  private fun analyze(session: Session, image: ImageProxy) {
    try {
      if (!live(session)) return
      require(image.format == ImageFormat.YUV_420_888)
      val stamp = image.imageInfo.timestamp
      if (!session.imageClock.admit(stamp)) {
        if (session.imageClock.invalid) fail(session, "image-clock-rollback")
        return
      }
      val plane = image.planes.firstOrNull() ?: throw IllegalArgumentException()
      val crop = image.cropRect
      val geometry = ImageGeometry(image.width, image.height, crop.left, crop.top, crop.right, crop.bottom,
        plane.rowStride, plane.pixelStride, image.imageInfo.rotationDegrees)
      val gray = copyGray(plane.buffer, geometry, session.outputProfile)
      val matched = session.join.take(stamp)
      // Attribute optical changes to an exactly matched image, never to result delivery order.
      if (matched != null) {
        if (session.physicalCameraSeen && matched.opticalKey != session.physicalCamera) {
          session.geometryEpoch = increment(session.geometryEpoch)
          session.geometry = null
        }
        session.physicalCameraSeen = true
        session.physicalCamera = matched.opticalKey
      }
      if (session.geometry?.sameUnrotatedPixelGeometry(geometry) == false) {
        session.geometryEpoch = increment(session.geometryEpoch)
      }
      session.geometry = geometry
      val rawMatrix = try {
        FloatArray(9).also { image.imageInfo.sensorToBufferTransformMatrix.getValues(it) }
          .takeIf { it.all { value -> value.isFinite() } }?.map { it.toDouble() }
      } catch (_: Exception) { null }
      val projectionKeys = setOf("androidLensIntrinsicCalibration", "androidLensDistortion", "cropRegion",
        "poseRotationXyzw", "poseTranslationMetersDeviceAxes", "distortionCorrectionModeRaw", "sensorPixelModeRaw",
        "zoomRatioRaw", "rotateAndCropModeRaw", "videoStabilizationModeRaw", "opticalStabilizationModeRaw")
      val metadataKey = mapOf("matrix" to rawMatrix, "matchedProjectionFields" to matched?.fields?.filterKeys { it in projectionKeys })
      if (session.projectionMetadataKey != null && session.projectionMetadataKey != metadataKey) {
        session.geometryEpoch = increment(session.geometryEpoch)
      }
      session.projectionMetadataKey = metadataKey
      val receipt = SystemClock.elapsedRealtimeNanos()
      val observationOrdinal = nextObservation(session) ?: return
      if (!session.frameDispatchPending.compareAndSet(false, true)) {
        session.frameDispatchDropped = increment(session.frameDispatchDropped)
        return
      }
      val token = session.frameAck.claim()
      if (token == null) { session.frameDispatchPending.set(false); return }
      val event = mapOf<String, Any?>(
        "protocol" to "walkthu-android-capture-v1", "kind" to "camera-frame-candidate", "token" to token,
        "sessionEpoch" to session.key, "frameId" to "${session.key}:image-coordinates", "frameEpoch" to session.geometryEpoch.toString(),
        "callbackFrameId" to token, "nativeFrameId" to null,
        "observationOrdinal" to observationOrdinal, "cameraBindingEpoch" to "${session.key}:camera-binding",
        "opticalFrameId" to "${session.key}:logical-camera-output", "opticalEpoch" to session.geometryEpoch.toString(),
        "opticalFrameQualification" to "logical-output-candidate;physical-lens-binding-unknown",
        "rawCameraCharacteristics" to session.rawCameraCharacteristics,
        "factoryCameraIdentity" to matched?.let { result -> session.factoryCameraIdentity?.plus(mapOf(
          "captureSessionDeviceCameraToken" to result.fields["sessionDeviceCameraToken"],
          "poseResultCameraToken" to result.fields["sessionDeviceCameraToken"],
          "activePhysicalCameraToken" to result.opticalKey?.let { session.cameraToken(it) }
        )) },
        "sensorToBufferTransformMatrix" to rawMatrix,
        "matrixSource" to "ImageInfo.getSensorToBufferTransformMatrix;ACTIVE-to-buffer",
        "imageInfoImplementationClass" to image.imageInfo.javaClass.name.takeIf { it.length <= 256 },
        "matrixPopulationEvidence" to null, "matrixQualification" to "unknown;interface-default-identity-is-not-evidence",
        "sensorMetadata" to sensorMetadata(session),
        "sourceClock" to mapOf("id" to "android-camera-imageinfo", "epoch" to session.key, "value" to stamp.toString(), "unit" to "ns", "semantics" to "api-image-timestamp", "timestampSource" to session.timestampSource),
        "receiptClock" to mapOf("id" to "android-elapsed-realtime", "epoch" to session.key, "value" to receipt.toString(), "unit" to "ns", "semantics" to "receipt-only"),
        "mappingErrorNs" to null, "captureResultMatched" to (matched != null), "captureResultFrameNumber" to matched?.frameNumber?.toString(),
        "physicalSensorFrameIdentity" to null, "opticalContextMatched" to (matched?.opticalKey != null),
        "captureResult" to matched?.fields, "sourceDimensions" to listOf(image.width, image.height),
        "cropRect" to listOf(crop.left, crop.top, crop.right, crop.bottom), "sourceRowStride" to plane.rowStride, "sourcePixelStride" to plane.pixelStride,
        "rotationDegreesToUpright" to geometry.rotationDegrees, "rotationAppliedToPixels" to false, "mirroring" to "unknown",
        "outputProfile" to session.outputProfile.wireName, "outputWidth" to gray.width, "outputHeight" to gray.height, "outputRowStride" to gray.width, "format" to "gray8",
        "pixelTransform" to "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
        "pixelsBase64" to if (pixelsEnabled) Base64.encodeToString(gray.bytes, Base64.NO_WRAP) else null,
        "droppedForUnacknowledgedFrame" to session.frameAck.dropped.toString(), "droppedUnmatchedCaptureResults" to session.join.dropped.toString(),
        "droppedBeforeCaptureResultWorker" to session.resultMailbox.dropped.toString(),
        "droppedBeforeMainDispatch" to session.frameDispatchDropped.toString(),
        "nativeBuildIdentity" to null, "intrinsics" to null, "extrinsics" to null, "metricPose" to null, "walkingHeadingRad" to null,
        "acquisitionQualification" to "unknown", "backendCalibrationEligible" to false
      )
      val gate = session.frameAck
      val publicationEpoch = session.geometryEpoch
      main.execute {
        try {
          if (live(session) && session.geometryEpoch == publicationEpoch && gate.owns(token)) {
            val payload = if (pixelsEnabled) event else event + ("pixelsBase64" to null)
            onFrame(payload + ("dispatchElapsedRealtimeNs" to SystemClock.elapsedRealtimeNanos().toString()))
          } else gate.withdrawUnpublished(token)
        } finally { session.frameDispatchPending.set(false) }
      }
    } catch (_: Exception) { fail(session, "invalid-image-buffer-or-geometry") }
    finally { image.close() }
  }

  private fun startImu(session: Session) {
    val manager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: run {
      status("capturing-candidates", "imu-manager-unavailable", session, mapOf("sensors" to mapOf("accelerometer" to "unavailable", "gyroscope" to "unavailable")))
      status("capturing-candidates", "auxiliary-manager-unavailable", session, mapOf("sensors" to mapOf("magnetic-field" to "unavailable", "pressure" to "unavailable")))
      return
    }
    session.sensorManager = manager
    fun auxiliaryFailure(slot: SensorSlot, reason: String) {
      slot.observationState = "failed"
      if (!slot.failureReported) {
        slot.failureReported = true
        main.execute { if (live(session)) status("capturing-candidates", reason, session, mapOf("sensorRegistrationId" to slot.id, "sensorTypeRaw" to slot.sensor.type, "auxiliaryState" to "failed")) }
      }
    }
    val listener = object : SensorEventCallback() {
      override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) { /* Not a pose/calibration quality flag. */ }
      override fun onSensorAdditionalInfo(info: SensorAdditionalInfo) {
        if (!live(session)) return
        val slot = session.sensorSlots[info.sensor.type]
        if (slot == null || slot.sensor !== info.sensor) {
          session.sensorIdentityDrops = increment(session.sensorIdentityDrops)
          slot?.additional?.invalidate()
          return
        }
        val ordinal = nextObservation(session) ?: return
        val floats = info.floatValues
        val integers = info.intValues
        if ((floats?.size ?: 0) > 64 || (integers?.size ?: 0) > 64 || floats?.any { !it.isFinite() } == true) {
          slot.additional.invalidate(); session.additionalInfoDrops = increment(session.additionalInfoDrops); return
        }
        val frame = AdditionalInfoFrame(info.type, info.serial, ordinal, SystemClock.elapsedRealtimeNanos(), floats?.map { it.toDouble() }, integers?.toList())
        if (!slot.additional.offer(frame)) session.additionalInfoDrops = increment(session.additionalInfoDrops)
      }
      override fun onSensorChanged(event: SensorEvent) {
        if (!live(session)) return
        val slot = session.sensorSlots[event.sensor.type]
        if (slot == null || slot.sensor !== event.sensor) { session.sensorIdentityDrops = increment(session.sensorIdentityDrops); return }
        val kind = when (event.sensor.type) {
          Sensor.TYPE_ACCELEROMETER -> "accelerometer"
          Sensor.TYPE_GYROSCOPE -> "gyroscope"
          Sensor.TYPE_MAGNETIC_FIELD -> "magnetic-field"
          Sensor.TYPE_PRESSURE -> "pressure"
          else -> return
        }
        val auxiliary = event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD || event.sensor.type == Sensor.TYPE_PRESSURE
        val clock = when (event.sensor.type) {
          Sensor.TYPE_ACCELEROMETER -> session.accelClock
          Sensor.TYPE_GYROSCOPE -> session.gyroClock
          else -> slot.clock
        }
        if (!clock.admit(event.timestamp)) {
          if (auxiliary) {
            session.auxDropped = increment(session.auxDropped)
            if (clock.invalid) auxiliaryFailure(slot, "auxiliary-clock-rollback")
          } else if (clock.invalid) fail(session, "imu-clock-rollback")
          return
        }
        val dimensions = if (event.sensor.type == Sensor.TYPE_PRESSURE) 1 else 3
        if (event.values.size < dimensions || event.values.take(dimensions).any { !it.isFinite() }) {
          if (auxiliary) { session.auxDropped = increment(session.auxDropped); auxiliaryFailure(slot, "auxiliary-invalid-value") }
          else fail(session, "invalid-imu-value")
          return
        }
        val receipt = SystemClock.elapsedRealtimeNanos()
        val ordinal = nextObservation(session) ?: return
        val values = event.values.take(dimensions).map { it.toDouble() }
        slot.lastVector = values
        slot.lastTimestampNs = event.timestamp.toString()
        slot.observationState = "observed"
        if (auxiliary) {
          if (session.auxBatch.size >= 32) { session.auxDropped = increment(session.auxDropped); return }
          session.auxBatch.add(mapOf(
            "kind" to kind, "typeRaw" to event.sensor.type, "registrationId" to slot.id,
            "registrationEpoch" to session.sensorRegistrationEpoch, "observationOrdinal" to ordinal,
            "timestampNs" to event.timestamp.toString(), "receiptElapsedRealtimeNs" to receipt.toString(),
            "values" to values, "unit" to if (event.sensor.type == Sensor.TYPE_PRESSURE) "hPa" else "uT",
            "accuracyRaw" to event.accuracy, "coordinateFrame" to if (event.sensor.type == Sensor.TYPE_PRESSURE) "scalar-pressure" else "android-sensor-device",
            "requestedPeriodUs" to slot.requestedPeriodUs, "observedCadence" to null, "axisTransform" to null
          ))
          if (session.auxBatch.size < 16 && receipt - session.lastAuxDispatch < 25000000L) return
          val token = session.auxAck.claim()
          if (token == null) { session.auxDropped = addCount(session.auxDropped, session.auxBatch.size); session.auxBatch.clear(); return }
          val batch = session.auxBatch.toList(); session.auxBatch.clear(); session.lastAuxDispatch = receipt
          val payload = mapOf(
            "protocol" to "walkthu-android-capture-v1", "kind" to "auxiliary-candidates", "token" to token,
            "sessionEpoch" to session.key, "sourceClockId" to "android-elapsed-realtime", "sourceClockUnit" to "ns", "samples" to batch,
            "droppedSamples" to session.auxDropped.toString(), "droppedBatchesForUnacknowledgedAuxiliary" to session.auxAck.dropped.toString(),
            "metricPose" to null, "walkingHeadingRad" to null, "floorChange" to null, "acquisitionQualification" to "unknown"
          )
          main.execute {
            if (live(session) && session.auxAck.owns(token)) onAuxiliary(payload)
            else session.auxAck.withdrawUnpublished(token)
          }
          return
        }
        // Keep the existing bounded buffer while the previous publication awaits ACK.
        session.imuBatch.offer(mapOf("kind" to kind, "timestampNs" to event.timestamp.toString(),
          "receiptElapsedRealtimeNs" to receipt.toString(), "values" to values,
          "unit" to if (kind == "accelerometer") "m/s2" else "rad/s", "gravityIncluded" to if (kind == "accelerometer") true else null,
          "accuracyRaw" to event.accuracy, "coordinateFrame" to "android-sensor-device", "axisTransform" to null,
          "registrationId" to slot.id, "registrationEpoch" to session.sensorRegistrationEpoch, "observationOrdinal" to ordinal))
        // Drain even after overflow: a full buffer must recover after a real ACK,
        // while its incremented loss counter still withdraws downstream eligibility.
        val delivery = session.imuBatch.takeReady(receipt) ?: return
        val token = delivery.token
        val batch = delivery.samples
        val payload = mapOf("protocol" to "walkthu-android-capture-v1", "kind" to "imu-candidates", "token" to token,
          "sessionEpoch" to session.key, "sourceClockId" to "android-elapsed-realtime", "sourceClockUnit" to "ns", "samples" to batch,
          "requestedPeriodUs" to 5000, "observedCadence" to null, "droppedSamples" to session.imuBatch.droppedSamples.toString(),
          "imuTransportPolicy" to RetainedImuBatch.POLICY, "pendingImuCapacity" to RetainedImuBatch.CAPACITY,
          "droppedBatchesForUnacknowledgedImu" to session.imuAck.dropped.toString(), "cameraImuClockMapping" to null,
          "cameraImuExtrinsics" to null, "metricPose" to null, "walkingHeadingRad" to null, "acquisitionQualification" to "unknown")
        main.execute { if (live(session) && session.imuAck.owns(token)) onImu(payload) }
      }
    }
    session.listener = listener
    val available = mutableMapOf<String, Any?>()
    val auxiliaryAvailable = mutableMapOf<String, Any?>()
    for ((kind, type, periodUs) in listOf(
      Triple("accelerometer", Sensor.TYPE_ACCELEROMETER, 5000), Triple("gyroscope", Sensor.TYPE_GYROSCOPE, 5000),
      Triple("magnetic-field", Sensor.TYPE_MAGNETIC_FIELD, 20000), Triple("pressure", Sensor.TYPE_PRESSURE, 100000)
    )) {
      val sensor = manager.getDefaultSensor(type)
      val slot = sensor?.let { SensorSlot(it, "${session.key}:registered-$kind", periodUs) }
      if (slot != null) session.sensorSlots[type] = slot
      val state = if (sensor == null) "unavailable" else try {
        if (manager.registerListener(listener, sensor, periodUs, 0, session.worker)) "requested" else "failed"
      } catch (_: Exception) { "failed" }
      slot?.registrationState = state
      if (type == Sensor.TYPE_ACCELEROMETER || type == Sensor.TYPE_GYROSCOPE) available[kind] = state else auxiliaryAvailable[kind] = state
    }
    status("capturing-candidates", "imu-availability", session, mapOf("sensors" to available, "requestedPeriodUs" to 5000, "observedCadence" to null))
    status("capturing-candidates", "auxiliary-availability", session, mapOf("sensors" to auxiliaryAvailable,
      "requestedPeriodUs" to mapOf("magnetic-field" to 20000, "pressure" to 100000), "observedCadence" to null))
  }

  private fun retireCloseObserver(session: Session) {
    session.closeTimeout?.let { Handler(android.os.Looper.getMainLooper()).removeCallbacks(it) }
    session.closeTimeout = null
    session.cameraObserver?.let { session.cameraInfo?.cameraState?.removeObserver(it) }
    session.cameraObserver = null
  }

  private fun halt(state: String, reason: String) {
    val session = current
    current = null
    generations.advance()
    var cleanupFailed = false
    if (session != null) {
      session.closed = true
      session.resultMailbox.close()
      try { session.listener?.let { session.sensorManager?.unregisterListener(it) } } catch (_: Exception) { cleanupFailed = true }
      val participation = session.cameraParticipation
      if (participation != null) {
        // Request BEFORE unbind: an initial/pre-open CLOSED is not closure proof.
        if (!participation.requestClose()) { participation.failClose(); cleanupFailed = true }
        if (!participation.released && session.cameraObserver != null) {
          val timeout = Runnable {
            if (!participation.released) {
              participation.failClose()
              // Keep the one broker-owned observer: a late actual CLOSED may recover.
              if (current == null && !destroyed) status("failed", "native-camera-close-unknown", session)
            }
          }
          session.closeTimeout = timeout
          Handler(android.os.Looper.getMainLooper()).postDelayed(timeout, 5000L)
        }
      }
      try { session.analysis?.clearAnalyzer() } catch (_: Exception) { cleanupFailed = true }
      val owned = listOfNotNull(session.preview, session.analysis)
      try { if (owned.isNotEmpty()) session.provider?.unbind(*owned.toTypedArray()) } catch (_: Exception) {
        participation?.failClose(); cleanupFailed = true
      }
      // Drain already-due analyzers: removing queued callbacks could skip ImageProxy.close().
      session.thread.quitSafely()
    }
    release(this)
    // Captured raw samples are never replayed on resume; a new session owns a new clock/frame epoch.
    if (!destroyed || reason == "view-disposed") status(if (cleanupFailed) "failed" else state, if (cleanupFailed) "cleanup-failed" else reason, session)
  }
}
