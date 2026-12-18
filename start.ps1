$ErrorActionPreference = "Stop"
$py = if (Test-Path "C:\sq\Scripts\python.exe") { "C:\sq\Scripts\python.exe" } else { "python" }

Write-Host "Starting SatQuery AI Backend on http://127.0.0.1:8000 ..."
Start-Process -FilePath $py -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", "8000" -NoNewWindow

Write-Host "Starting SatQuery AI Frontend on http://localhost:3000 ..."
Push-Location frontend
npm run dev
Pop-Location
