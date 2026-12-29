# Draws each PDF in files/ with Windows' own PDF code (what Edge's file preview
# and the Photos app use), one picture a page.
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
$ofResult = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$ofAction = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and !$_.IsGenericMethod })[0]
function Get-Result($operation, $type) { $task = $ofResult.MakeGenericMethod($type).Invoke($null, @($operation)); $task.Wait(); $task.Result }
$folder = Join-Path $env:OUT 'viewer'
New-Item -ItemType Directory -Force $folder | Out-Null
foreach ($pdf in Get-ChildItem (Join-Path $PSScriptRoot 'files/*.pdf')) {
  $file = Get-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($pdf.FullName)) ([Windows.Storage.StorageFile])
  $document = Get-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
  for ($i = 0; $i -lt $document.PageCount; $i++) {
    $page = $document.GetPage($i)
    $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $ofAction.Invoke($null, @($page.RenderToStreamAsync($stream))).Wait()
    $read = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    $out = [System.IO.File]::Create((Join-Path $folder "$($pdf.BaseName)-$($i + 1).png"))
    $read.CopyTo($out); $out.Close()
  }
  Write-Output "$($pdf.Name): $($document.PageCount) pages"
}
