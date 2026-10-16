  struct IncrementalWorker {
    Vec3 bg, ba, accel_cov, gyro_cov;
    OpticalFlowResult::Ptr prev_frame;
    typename ImuData<Scalar>::Ptr data;
    ImuData<double>::Ptr last_ingested;
    int64_t oldest_ingested = -1;
    bool closed = false;
    bool failed = false;
  };
  std::unique_ptr<IncrementalWorker> incremental;
