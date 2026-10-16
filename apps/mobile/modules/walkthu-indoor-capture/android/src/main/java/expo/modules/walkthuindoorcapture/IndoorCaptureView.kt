package expo.modules.walkthuindoorcapture

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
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
  private val main = ContextCompat.getMainExecutor(context)
  private val previewView = PreviewView(context)
  private val generations = Generation()
  private var desired = false
  private var destroyed = false
  private var initialized = false
  private var owner: LifecycleOwner? = null
  @Volatile private var current: Session? = null
  @Volatile var pixelsEnabled = false

  private class Session(val ticket: Long) {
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
    var geometry: ImageGeometry? = null
    @Volatile var geometryEpoch = 0L
    val frameAck = AckWindow("$key:frame-transport")
    val imuAck = AckWindow("$key:imu")
    val imuBatch = ArrayList<Map<String, Any?>>(32)
    var lastImuDispatch = 0L
    var imuDropped = 0L
    var physicalCamera: String? = null
    @Volatile var timestampSource = "unknown"
    var physicalCameraSeen = false
    var cameraInfo: androidx.camera.core.CameraInfo? = null
    var cameraObserver: Observer<CameraState>? = null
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
    desired = active
    if (active) begin() else halt("off", "explicit-stop")
  }
  fun acknowledgeFrame(token: String) = current?.frameAck?.acknowledge(token) ?: false
  fun acknowledgeImu(token: String) = current?.imuAck?.acknowledge(token) ?: false
  fun dispose() {
    destroyed = true
    desired = false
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
    val session = try { Session(generations.advance()) } catch (_: Exception) {
      release(this); status("failed", "capture-worker-start-failed"); return
    }
    current = session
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
              fields = captureFields(result)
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
        val camera = provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
        session.cameraInfo = camera.cameraInfo
        var opened = false
        val observer = Observer<CameraState> { state ->
          if (live(session)) {
            if (state.type == CameraState.Type.OPEN) opened = true
            if (state.error != null || (opened && (state.type == CameraState.Type.CLOSED || state.type == CameraState.Type.CLOSING))) {
              halt("failed", "camera-state-unavailable")
            }
          }
        }
        session.cameraObserver = observer
        camera.cameraInfo.cameraState.observe(lifecycleOwner, observer)
        if (!live(session)) return@addListener
        session.timestampSource = try {
          when (Camera2CameraInfo.from(camera.cameraInfo).getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE)) {
            CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME -> "api-reported-realtime"
            else -> "unknown"
          }
        } catch (_: Exception) { "unknown" }
        startImu(session)
        status("capturing-candidates", "camera-bound-calibration-unknown", session)
      } catch (_: Exception) { if (live(session)) halt("failed", "camera-bind-failed") }
    }, main)
  }

  private fun captureFields(result: TotalCaptureResult): Map<String, Any?> {
    fun values(input: FloatArray?, length: Int): List<Double>? = input?.takeIf { it.size == length && it.all { value -> value.isFinite() } }?.map { it.toDouble() }
    return mapOf(
      "sensorTimestampNs" to result.get(CaptureResult.SENSOR_TIMESTAMP)?.toString(),
      "exposureDurationNs" to result.get(CaptureResult.SENSOR_EXPOSURE_TIME)?.takeIf { it >= 0 }?.toString(),
      "rollingShutterSkewNs" to result.get(CaptureResult.SENSOR_ROLLING_SHUTTER_SKEW)?.takeIf { it >= 0 }?.toString(),
      "androidLensIntrinsicCalibration" to values(result.get(CaptureResult.LENS_INTRINSIC_CALIBRATION), 5),
      "androidLensDistortion" to if (android.os.Build.VERSION.SDK_INT >= 28) values(result.get(CaptureResult.LENS_DISTORTION), 5) else null,
      "cropRegion" to result.get(CaptureResult.SCALER_CROP_REGION)?.let { listOf(it.left, it.top, it.right, it.bottom) },
      "interpretation" to "raw-android-camera2-fields-not-transformed-video-calibration"
    )
  }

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
      val gray = copyGray(plane.buffer, geometry)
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
      if (session.geometry != null && session.geometry != geometry) {
        session.geometryEpoch = increment(session.geometryEpoch)
      }
      session.geometry = geometry
      val receipt = SystemClock.elapsedRealtimeNanos()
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
        "sourceClock" to mapOf("id" to "android-camera-imageinfo", "epoch" to session.key, "value" to stamp.toString(), "unit" to "ns", "semantics" to "api-image-timestamp", "timestampSource" to session.timestampSource),
        "receiptClock" to mapOf("id" to "android-elapsed-realtime", "epoch" to session.key, "value" to receipt.toString(), "unit" to "ns", "semantics" to "receipt-only"),
        "mappingErrorNs" to null, "captureResultMatched" to (matched != null), "captureResultFrameNumber" to matched?.frameNumber?.toString(),
        "physicalSensorFrameIdentity" to null, "opticalContextMatched" to (matched?.opticalKey != null),
        "captureResult" to matched?.fields, "sourceDimensions" to listOf(image.width, image.height),
        "cropRect" to listOf(crop.left, crop.top, crop.right, crop.bottom), "sourceRowStride" to plane.rowStride, "sourcePixelStride" to plane.pixelStride,
        "rotationDegreesToUpright" to geometry.rotationDegrees, "rotationAppliedToPixels" to false, "mirroring" to "unknown",
        "outputWidth" to gray.width, "outputHeight" to gray.height, "outputRowStride" to gray.width, "format" to "gray8",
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
      return
    }
    session.sensorManager = manager
    val listener = object : SensorEventListener {
      override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) { /* This is not a camera/VIO quality flag. */ }
      override fun onSensorChanged(event: SensorEvent) {
        if (!live(session)) return
        val kind = when (event.sensor.type) { Sensor.TYPE_ACCELEROMETER -> "accelerometer"; Sensor.TYPE_GYROSCOPE -> "gyroscope"; else -> return }
        val clock = if (kind == "accelerometer") session.accelClock else session.gyroClock
        if (!clock.admit(event.timestamp)) {
          if (clock.invalid) fail(session, "imu-clock-rollback")
          return
        }
        if (event.values.size < 3 || event.values.take(3).any { !it.isFinite() }) {
          fail(session, "invalid-imu-value"); return
        }
        val receipt = SystemClock.elapsedRealtimeNanos()
        if (session.imuBatch.size >= 32) { session.imuDropped = increment(session.imuDropped); return }
        session.imuBatch.add(mapOf("kind" to kind, "timestampNs" to event.timestamp.toString(),
          "receiptElapsedRealtimeNs" to receipt.toString(), "values" to event.values.take(3).map { it.toDouble() },
          "unit" to if (kind == "accelerometer") "m/s2" else "rad/s", "gravityIncluded" to if (kind == "accelerometer") true else null,
          "accuracyRaw" to event.accuracy, "coordinateFrame" to "android-sensor-device", "axisTransform" to null))
        if (session.imuBatch.size < 16 && receipt - session.lastImuDispatch < 25000000L) return
        val token = session.imuAck.claim()
        if (token == null) { session.imuDropped = addCount(session.imuDropped, session.imuBatch.size); session.imuBatch.clear(); return }
        val batch = session.imuBatch.toList()
        session.imuBatch.clear()
        session.lastImuDispatch = receipt
        val payload = mapOf("protocol" to "walkthu-android-capture-v1", "kind" to "imu-candidates", "token" to token,
          "sessionEpoch" to session.key, "sourceClockId" to "android-elapsed-realtime", "sourceClockUnit" to "ns", "samples" to batch,
          "requestedPeriodUs" to 5000, "observedCadence" to null, "droppedSamples" to session.imuDropped.toString(),
          "droppedBatchesForUnacknowledgedImu" to session.imuAck.dropped.toString(), "cameraImuClockMapping" to null,
          "cameraImuExtrinsics" to null, "metricPose" to null, "walkingHeadingRad" to null, "acquisitionQualification" to "unknown")
        main.execute { if (live(session) && session.imuAck.owns(token)) onImu(payload) }
      }
    }
    session.listener = listener
    val available = mutableMapOf<String, Any?>()
    for ((kind, type) in listOf("accelerometer" to Sensor.TYPE_ACCELEROMETER, "gyroscope" to Sensor.TYPE_GYROSCOPE)) {
      val sensor = manager.getDefaultSensor(type)
      available[kind] = if (sensor == null) "unavailable" else if (manager.registerListener(listener, sensor, 5000, 0, session.worker)) "requested" else "failed"
    }
    status("capturing-candidates", "imu-availability", session, mapOf("sensors" to available, "requestedPeriodUs" to 5000, "observedCadence" to null))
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
      try { session.cameraObserver?.let { session.cameraInfo?.cameraState?.removeObserver(it) } } catch (_: Exception) { cleanupFailed = true }
      try { session.analysis?.clearAnalyzer() } catch (_: Exception) { cleanupFailed = true }
      val owned = listOfNotNull(session.preview, session.analysis)
      try { if (owned.isNotEmpty()) session.provider?.unbind(*owned.toTypedArray()) } catch (_: Exception) { cleanupFailed = true }
      // Drain already-due analyzers: removing queued callbacks could skip ImageProxy.close().
      session.thread.quitSafely()
    }
    release(this)
    // Captured raw samples are never replayed on resume; a new session owns a new clock/frame epoch.
    if (!destroyed || reason == "view-disposed") status(if (cleanupFailed) "failed" else state, if (cleanupFailed) "cleanup-failed" else reason, session)
  }
}
