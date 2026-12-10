param([string]$InputPath, [string]$OutputPath)
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
try {
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $word.AutomationSecurity = 3
    $word.Options.UpdateLinksAtOpen = $false
    $document = $word.Documents.Open($InputPath, $false, $true)
    try {
        $document.SaveAs2($OutputPath, 16)
    } finally {
        $document.Close(0)
    }
} finally {
    $word.Quit(0)
}
