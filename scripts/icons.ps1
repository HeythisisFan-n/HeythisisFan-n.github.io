param(
    [ValidateRange(0, 1)][double]$CenterX = 0.46,
    [ValidateRange(0, 1)][double]$CenterY = 0.4
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$icons = Join-Path $root 'static/icons'
New-Item -ItemType Directory -Force $icons | Out-Null
$photo = [Drawing.Image]::FromFile((Join-Path $root '.local/avatar.jpg'))
function Export-Icon($name, [int]$size, [double]$fraction) {
    $side = [int]([Math]::Min($photo.Width, $photo.Height) * $fraction)
    $x = [Math]::Max(0, [Math]::Min($photo.Width - $side, [int]($photo.Width * $CenterX - $side / 2)))
    $y = [Math]::Max(0, [Math]::Min($photo.Height - $side, [int]($photo.Height * $CenterY - $side / 2)))
    $image = [Drawing.Bitmap]::new($size, $size)
    $graphics = [Drawing.Graphics]::FromImage($image)
    try {
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $dest = [Drawing.Rectangle]::new(0, 0, $size, $size)
        $graphics.DrawImage($photo, $dest, $x, $y, $side, $side, [Drawing.GraphicsUnit]::Pixel)
        $image.Save((Join-Path $icons $name), [Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $graphics.Dispose()
        $image.Dispose()
    }
}
try {
    Export-Icon 'avatar.png' 256 0.77
    Export-Icon 'apple-touch-icon.png' 180 0.63
    $sizes = 16, 32, 48
    foreach ($size in $sizes) { Export-Icon "favicon-$size.png" $size 0.47 }
} finally { $photo.Dispose() }

# ICO directory followed by one PNG payload for each resolution.
$writer = [IO.BinaryWriter]::new([IO.File]::Create((Join-Path $root 'static/favicon.ico')))
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    $frames = @{}
    foreach ($size in $sizes) {
        $frames[$size] = [IO.File]::ReadAllBytes((Join-Path $icons "favicon-$size.png"))
        $writer.Write([byte[]]@($size, $size, 0, 0))
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$size].Length)
        $writer.Write([uint32]$offset)
        $offset += $frames[$size].Length
    }
    foreach ($size in $sizes) { $writer.Write([byte[]]$frames[$size]) }
} finally { $writer.Dispose() }
