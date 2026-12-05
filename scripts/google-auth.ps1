# Lấy refresh token Google cho job hằng ngày (chạy trên máy cá nhân).
# Hỏi Client ID / Client secret ngay trong terminal, không lưu vào file nào.
# Token được chép thẳng vào clipboard, không in ra màn hình.
$id = Read-Host 'Dan Google Client ID'
$sec = Read-Host 'Dan Google Client secret' -AsSecureString
$env:GOOGLE_CLIENT_ID = $id
$env:GOOGLE_CLIENT_SECRET = [System.Net.NetworkCredential]::new('', $sec).Password
$env:TOKEN_TO_CLIPBOARD = '1'
try {
  npm.cmd run job:google-auth
} finally {
  Remove-Item Env:GOOGLE_CLIENT_ID, Env:GOOGLE_CLIENT_SECRET, Env:TOKEN_TO_CLIPBOARD -ErrorAction SilentlyContinue
}
