Pod::Spec.new do |s|
  s.name = 'MujikFeedback'
  s.version = '1.0.0'
  s.summary = 'Touch feedback for Mujik'
  s.author = 'Mujik'
  s.license = { :type => 'Proprietary' }
  s.homepage = 'https://github.com/chimt4chi/mujik'
  s.source = { :git => 'https://github.com/chimt4chi/mujik.git' }
  s.platform = :ios, '16.4'
  s.static_framework = true
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
end
