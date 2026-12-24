# export_pdf.ps1 — PPTX → PDF + per-slide PNG renders (PowerPoint COM)
$ErrorActionPreference = "Stop"
$dir = "C:\Users\klila\dawra-tn\presentation"
$pptx = Join-Path $dir "DAWRA_TN_Pitch_Deck.pptx"
$pdf  = Join-Path $dir "DAWRA_TN_Pitch_Deck.pdf"
$png  = Join-Path $dir "preview"
if (Test-Path $png) { Remove-Item $png -Recurse -Force }
New-Item -ItemType Directory -Path $png | Out-Null

$pp = New-Object -ComObject PowerPoint.Application
try {
    $pres = $pp.Presentations.Open($pptx, $true, $false, $false)  # readonly, no window
    $pres.SaveAs($pdf, 32)   # ppSaveAsPDF
    foreach ($slide in $pres.Slides) {
        $slide.Export((Join-Path $png ("slide-{0:d2}.png" -f $slide.SlideIndex)), "PNG", 1600, 900)
    }
    $count = $pres.Slides.Count
    $pres.Close()
    "exported $count slides -> pdf + png"
} finally {
    $pp.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($pp) | Out-Null
}
