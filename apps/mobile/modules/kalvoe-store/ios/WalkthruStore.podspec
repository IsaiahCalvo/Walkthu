Pod::Spec.new do |s|
  s.name           = 'WalkthruStore'
  s.version        = '1.0.0'
  s.summary        = 'The App Store in the Kal Voe iPhone apps (KAL-1087)'
  s.description    = s.summary
  s.author         = 'Kal Voe'
  s.homepage       = 'https://kalvoe.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
