# Reads the resolved values of each .pptx file in a folder through PowerPoint COM, for the benchmark oracle (Tasks 136 and 165).
# Usage: powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/design-benchmark/read-com.ps1 -Folder <path>
# Writes one JSON array to standard output. Sizes are points. Colours are RRGGBB.
# Office gives a true state as -1 (msoTrue) and a mixed state as -2, so each state is compared with -1.
param([Parameter(Mandatory = $true)][string]$Folder)

$ErrorActionPreference = 'Stop'

function ConvertTo-Hex([int]$Bgr) {
  $red = $Bgr -band 0xFF
  $green = ($Bgr -shr 8) -band 0xFF
  $blue = ($Bgr -shr 16) -band 0xFF
  return '{0:X2}{1:X2}{2:X2}' -f $red, $green, $blue
}

# Adds the fill, the line, the first adjustment, the group items and the table cells of a shape to its row.
function Add-Style($Row, $Shape) {
  $table = $Shape.HasTable -eq -1
  $group = $Shape.Type -eq 6
  if (-not $table -and -not $group) {
    if ($Shape.Fill.Visible -eq -1) { $Row.fill = ConvertTo-Hex $Shape.Fill.ForeColor.RGB }
    if ($Shape.Line.Visible -eq -1) {
      $Row.line = [ordered]@{ weight = $Shape.Line.Weight; color = ConvertTo-Hex $Shape.Line.ForeColor.RGB }
    }
  }
  if ($Shape.Type -eq 1 -and $Shape.Adjustments.Count -ge 1) { $Row.adjustments = $Shape.Adjustments.Item(1) }
  if ($group) {
    $items = New-Object System.Collections.Generic.List[object]
    foreach ($item in $Shape.GroupItems) {
      $items.Add([ordered]@{
        left = $item.Left
        top = $item.Top
        width = $item.Width
        height = $item.Height
        fill = ConvertTo-Hex $item.Fill.ForeColor.RGB
      })
    }
    $Row.items = $items
  }
  if ($table) {
    $cells = New-Object System.Collections.Generic.List[object]
    for ($c = 1; $c -le $Shape.Table.Columns.Count; $c++) {
      $cell = $Shape.Table.Cell(1, $c).Shape
      $cells.Add([ordered]@{
        text = $cell.TextFrame.TextRange.Text
        fill = ConvertTo-Hex $cell.Fill.ForeColor.RGB
      })
    }
    $Row.cells = $cells
  }
}

$rows = New-Object System.Collections.Generic.List[object]
$app = New-Object -ComObject PowerPoint.Application
try {
  foreach ($file in Get-ChildItem -LiteralPath $Folder -Filter '*.pptx' | Sort-Object Name) {
    $presentation = $null
    try {
      # ReadOnly, Untitled = false, WithWindow = false
      $presentation = $app.Presentations.Open($file.FullName, $true, $false, $false)
      $rows.Add([ordered]@{
        file = $file.Name
        slideWidth = $presentation.PageSetup.SlideWidth
        slideHeight = $presentation.PageSetup.SlideHeight
      })
      for ($s = 1; $s -le $presentation.Slides.Count; $s++) {
        $slide = $presentation.Slides.Item($s)
        $rows.Add([ordered]@{
          file = $file.Name
          slide = $s
          background = ConvertTo-Hex $slide.Background.Fill.ForeColor.RGB
          followMaster = ($slide.FollowMasterBackground -eq -1)
        })
        foreach ($shape in $slide.Shapes) {
          $row = [ordered]@{
            file = $file.Name
            slide = $s
            name = $shape.Name
            type = $shape.Type
            left = $shape.Left
            top = $shape.Top
            width = $shape.Width
            height = $shape.Height
          }
          if ($shape.HasTextFrame -and $shape.TextFrame.HasText) {
            $range = $shape.TextFrame.TextRange
            $row.text = $range.Text
            $runs = New-Object System.Collections.Generic.List[object]
            for ($r = 1; $r -le $range.Runs().Count; $r++) {
              $run = $range.Runs($r)
              $runs.Add([ordered]@{
                font = $run.Font.Name
                size = $run.Font.Size
                color = ConvertTo-Hex $run.Font.Color.RGB
              })
            }
            $row.runs = $runs
          }
          Add-Style $row $shape
          $rows.Add($row)
        }
      }
    } catch {
      $rows.Add([ordered]@{ file = $file.Name; error = $_.Exception.Message })
    } finally {
      if ($null -ne $presentation) { $presentation.Close() }
    }
  }
} finally {
  $app.Quit()
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}

ConvertTo-Json -InputObject $rows.ToArray() -Depth 6
