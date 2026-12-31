$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$buffer=New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($buffer)
$buffer.Position=0
$engine=New-Object System.Speech.Recognition.SpeechRecognitionEngine -ArgumentList ([Globalization.CultureInfo]'en-GB')
try {
  $format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $engine.MaxAlternates=4
  $segments=@()
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.SetInputToAudioStream($buffer,$format)
  for($i=0;$i -lt 16;$i++){
    $result=$engine.Recognize([TimeSpan]::FromSeconds(4))
    if(!$result){break}
    $segments+=@($result)
  }
  if ($segments.Count -gt 0) {
    $choices=@()
    if ($segments.Count -eq 1) { $choices=@($segments[0].Alternates | ForEach-Object { $_.Text } | Where-Object { $_ -ne $segments[0].Text } | Select-Object -Unique -First 3) }
    [Console]::WriteLine((ConvertTo-Json -Compress -InputObject @{text=($segments.Text -join " ");alternatives=$choices}))
  }
} finally { $engine.Dispose();$buffer.Dispose() }
