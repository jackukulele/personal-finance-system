# Lấy refresh token Google cho job hằng ngày (chạy trên máy cá nhân).
# Ưu tiên đọc file client_secret_*.json mới nhất trong Downloads (tải từ Google Cloud),
# dùng xong thì xoá file. Không có file thì hỏi Client ID / secret trong terminal.
# Token được chép thẳng vào clipboard, không in ra màn hình.
$dl = Join-Path $env:USERPROFILE 'Downloads'
$file = Get-ChildItem -Path $dl -Filter 'client_secret_*.json' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($file) {
  $j = Get-Content $file.FullName -Raw | ConvertFrom-Json
  $c = if ($j.installed) { $j.installed } else { $j.web }
  $env:GOOGLE_CLIENT_ID = $c.client_id
  $env:GOOGLE_CLIENT_SECRET = $c.client_secret
  Write-Host "Dung file $($file.Name)"
} else {
  $id = Read-Host 'Dan Google Client ID'
  $sec = Read-Host 'Dan Google Client secret' -AsSecureString
  $env:GOOGLE_CLIENT_ID = $id.Trim()
  $env:GOOGLE_CLIENT_SECRET = [System.Net.NetworkCredential]::new('', $sec).Password.Trim()
}
$env:TOKEN_TO_CLIPBOARD = '1'
try {
  npm.cmd run job:google-auth
  if ($LASTEXITCODE -eq 0 -and $file) {
    Remove-Item $file.FullName
    Write-Host 'Da xoa file client_secret khoi Downloads.'
  }
} finally {
  Remove-Item Env:GOOGLE_CLIENT_ID, Env:GOOGLE_CLIENT_SECRET, Env:TOKEN_TO_CLIPBOARD -ErrorAction SilentlyContinue
}
