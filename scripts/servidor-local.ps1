# Servidor estático mínimo para probar en local sin instalar nada.
#   powershell -ExecutionPolicy Bypass -File scripts\servidor-local.ps1
# Luego abre http://localhost:8080/docs/  (web)  o  http://localhost:8080/tests/  (tests)
param([int]$Puerto = 8080)

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tipos = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8';
            '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png' }

$servidor = [System.Net.HttpListener]::new()
$servidor.Prefixes.Add("http://localhost:$Puerto/")
$servidor.Start()
Write-Host "Sirviendo $raiz en http://localhost:$Puerto/  (Ctrl+C para parar)"

try {
  while ($servidor.IsListening) {
    $ctx = $servidor.GetContext()
    $ruta = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($ruta -eq '' -or $ruta.EndsWith('/')) { $ruta += 'index.html' }
    $fichero = [System.IO.Path]::GetFullPath((Join-Path $raiz $ruta))
    if ($fichero.StartsWith($raiz) -and (Test-Path $fichero -PathType Leaf)) {
      $bytes = [System.IO.File]::ReadAllBytes($fichero)
      $tipo = $tipos[[System.IO.Path]::GetExtension($fichero)]
      $ctx.Response.ContentType = $(if ($tipo) { $tipo } else { 'application/octet-stream' })
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
    }
    $ctx.Response.Close()
  }
} finally {
  $servidor.Stop()
}
