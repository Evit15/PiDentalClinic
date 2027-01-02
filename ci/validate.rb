require 'yaml'
require 'open3'
files = Dir['azure-pipelines-*.yml', 'ci/*.yml']
abort unless files.size >= 5
def check(node)
  case node
  when Hash
    if node.key?('bash')
      _, err, result = Open3.capture3('bash', '-n', stdin_data: node.fetch('bash'))
      abort err unless result.success?
    end
    abort if node.key?('template') && !File.file?(node['template'])
    node.each_value { |v| check(v) }
  when Array
    node.each { |v| check(v) }
  end
end
files.each do |file|
  doc = YAML.safe_load(File.read(file))
  abort unless doc.is_a?(Hash)
  if file.start_with?('azure-') && file != 'azure-pipelines-ci.yml'
    abort unless doc.values_at('trigger', 'pr') == %w[none none]
  end
  check(doc)
end
Dir['ci/*.sh', 'scripts/rehearse_grants.sh'].each { |f| abort unless system('bash', '-n', f) }
puts "#{files.size} YAML files and Bash syntax checked"
