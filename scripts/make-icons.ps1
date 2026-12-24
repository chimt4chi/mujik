# Draws the app icon ("Seek wave": the app's own seek bar, mid-song) at every size the app, website and Windows app need.
# Run from the project folder on Windows:  powershell -ExecutionPolicy Bypass -File scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
# x, height, width, colour, strength in the one-colour version; on a 1024 square
$bars = @(
  @(190, 150, 50, '#FF6B5B', 255), @(280, 330, 50, '#FF6B5B', 255), @(370, 220, 50, '#FF6B5B', 255), @(460, 470, 50, '#FF6B5B', 255),
  @(556, 620, 34, '#F7F1FF', 255),
  @(652, 400, 50, '#8A74C4', 140), @(742, 240, 50, '#8A74C4', 140), @(832, 130, 50, '#8A74C4', 140)
)
function New-Capsule([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}
function Save-Icon([string]$file, [int]$size, [string]$ground, [double]$scale, [bool]$mono) {
  $b = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
  $g.ScaleTransform($size / 1024, $size / 1024)
  if ($ground -ne 'none') {
    $brush = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.PointF -2, -2), (New-Object Drawing.PointF 1026, 1026), ([Drawing.Color]::Black), ([Drawing.Color]::White)
    $mix = New-Object Drawing.Drawing2D.ColorBlend 3
    $mix.Colors = @('#4A2B6B', '#2A1B45', '#15101E' | ForEach-Object { [Drawing.ColorTranslator]::FromHtml($_) })
    $mix.Positions = [single[]]@(0, 0.55, 1)
    $brush.InterpolationColors = $mix
    if ($ground -eq 'rounded') { $g.FillPath($brush, (New-Capsule 0 0 1024 1024 235)) } else { $g.FillRectangle($brush, -2, -2, 1028, 1028) }
  }
  if ($scale -gt 0) {
    foreach ($r in $bars) {
      $w = $r[2] * $scale; $h = $r[1] * $scale
      # the wave runs from 165 to 857, so its middle is 511
      $x = 512 + ($r[0] - 511) * $scale - $w / 2
      $c = if ($mono) { [Drawing.Color]::FromArgb($r[4], 255, 255, 255) } else { [Drawing.ColorTranslator]::FromHtml($r[3]) }
      $g.FillPath((New-Object Drawing.SolidBrush $c), (New-Capsule $x (512 - $h / 2) $w $h ($w / 2)))
    }
  }
  $g.Dispose()
  $b.Save((Join-Path $root $file), [Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}
Save-Icon 'assets/icon.png' 1024 'square' 1 $false
# Android cuts its own shape out of the middle two thirds of these three
Save-Icon 'assets/android-icon-background.png' 512 'square' 0 $false
Save-Icon 'assets/android-icon-foreground.png' 512 'none' 0.72 $false
Save-Icon 'assets/android-icon-monochrome.png' 432 'none' 0.72 $true
Save-Icon 'assets/favicon.png' 48 'rounded' 1.12 $false
Save-Icon 'assets/splash-icon.png' 1024 'rounded' 1 $false
Save-Icon 'assets/logo.png' 192 'rounded' 1.08 $false
Save-Icon 'desktop/build/icon.png' 1024 'rounded' 1.05 $false
# The wide picture on an Android TV's home screen
$b = New-Object Drawing.Bitmap 320, 180
$g = [Drawing.Graphics]::FromImage($b)
$g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'; $g.TextRenderingHint = 'AntiAlias'
$brush = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.PointF -1, -1), (New-Object Drawing.PointF 321, 181), ([Drawing.ColorTranslator]::FromHtml('#4A2B6B')), ([Drawing.ColorTranslator]::FromHtml('#15101E'))
$g.FillRectangle($brush, -1, -1, 322, 182)
$k = 0.16
foreach ($r in $bars) {
  $w = $r[2] * $k; $h = $r[1] * $k
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml($r[3]))), (New-Capsule (88 + ($r[0] - 511) * $k - $w / 2) (90 - $h / 2) $w $h ($w / 2)))
}
$fonts = New-Object Drawing.Text.PrivateFontCollection
$fonts.AddFontFile((Join-Path $root 'node_modules/@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf'))
$style = [Drawing.FontStyle]([Enum]::GetValues([Drawing.FontStyle]) | Where-Object { $fonts.Families[0].IsStyleAvailable($_) } | Select-Object -First 1)
$middle = New-Object Drawing.StringFormat; $middle.LineAlignment = 'Center'
$g.DrawString('Mujik', (New-Object Drawing.Font $fonts.Families[0], 46, $style, ([Drawing.GraphicsUnit]::Pixel)), (New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml('#F7F1FF'))), (New-Object Drawing.RectangleF 156, 0, 164, 180), $middle)
$g.Dispose(); $b.Save((Join-Path $root 'assets/tv-banner.png'), [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
