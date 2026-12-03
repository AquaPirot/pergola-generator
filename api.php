<?php
/* ═══ PROHORECA AG GROUP — API za sinhronizaciju projekata ═══
   Radi uz config.php (DB podaci + šifra za sinhronizaciju).
   Akcije: ?action=list | save | delete  (POST, JSON telo)          */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require __DIR__ . '/config.php';

function out($ok, $data = null, $err = null) {
  echo json_encode(['ok' => $ok, 'data' => $data, 'error' => $err], JSON_UNESCAPED_UNICODE);
  exit;
}

function ponude_dir() { return defined('PONUDE_DIR') ? PONUDE_DIR : __DIR__ . '/ponude'; }

/* ═══ PRAĆENJE OTVARANJA PONUDE (poruka na Telegram) ═══
   Uz svaku ponudu stoji mali fajl ponude/pracenje/<id>.php: broj kupca, koliko puta je otvorena
   i kad je koji pregledač poslednji put gledao. Fajl počinje sa <?php exit; ?> pa se ne može
   pročitati preko interneta, a folder je dodatno zaključan (.htaccess). */
function pr_fajl($dir, $id) {
  $pd = $dir . '/pracenje';
  if (!is_dir($pd)) {
    @mkdir($pd, 0755, true);
    @file_put_contents($pd . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    @file_put_contents($pd . '/index.html', '');
  }
  return $pd . '/' . $id . '.php';
}
function pr_kod($d) { return "<?php exit; ?>\n" . json_encode($d, JSON_UNESCAPED_UNICODE); }
function pr_dekod($t) { $i = strpos((string)$t, "\n"); $d = $i === false ? null : json_decode(substr($t, $i + 1), true); return is_array($d) ? $d : null; }
function pr_tel($t) { return mb_substr(trim(preg_replace('/[^\d+ \/()-]/', '', (string)$t)), 0, 30); }
/* Poruka na Telegram — samo ako su u config.php upisani TG_TOKEN i TG_CHAT */
function tg_posalji($txt) {
  if (defined('TG_PROBA_FAJL')) return @file_put_contents(TG_PROBA_FAJL, $txt . "\n", FILE_APPEND) !== false;   // samo za proveru (testovi)
  if (!defined('TG_TOKEN') || !defined('TG_CHAT') || TG_TOKEN === '' || TG_CHAT === '') return false;
  $url  = 'https://api.telegram.org/bot' . TG_TOKEN . '/sendMessage';
  $post = http_build_query(['chat_id' => TG_CHAT, 'text' => $txt, 'disable_web_page_preview' => 'true']);
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $post, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 6]);
    $r = curl_exec($c); $kod = curl_getinfo($c, CURLINFO_HTTP_CODE); curl_close($c);
    return $r !== false && $kod == 200;
  }
  $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => "Content-Type: application/x-www-form-urlencoded\r\n", 'content' => $post, 'timeout' => 6]]);
  return @file_get_contents($url, false, $ctx) !== false;
}

/* Čišćenje starih ponuda — najviše jednom dnevno, pri objavi nove.
   Ponuda starija od PONUDE_DANA (podrazumevano 30) zamenjuje se kratkom stranicom
   „ponuda je istekla" sa kontaktom, a njena slika za pregled linka se briše.
   Godinu dana posle toga briše se i ta kratka stranica. PONUDE_DANA = 0 isključuje čišćenje. */
function ponude_cisti($dir) {
  $dana = defined('PONUDE_DANA') ? (int)PONUDE_DANA : 30;
  if ($dana <= 0) return;
  $znak = $dir . '/.ciscenje';
  if (file_exists($znak) && @filemtime($znak) > time() - 86400) return;
  @touch($znak);
  $granica = time() - $dana * 86400;
  $rok = [];   // po ponudi: rok važenja iz fajla praćenja (od v83) — link traje bar rok + 15 dana
  foreach ((@scandir($dir) ?: []) as $f) {
    if (!preg_match('/^[0-9a-f]{12}\.(html|jpg|png|webp)$/', $f, $m)) continue;   // samo fajlovi koje pravi ovaj program
    $p = $dir . '/' . $f;
    $t = @filemtime($p);
    if (!$t || $t > $granica) continue;
    $id = substr($f, 0, 12);
    if (!isset($rok[$id])) { $pd = is_file($dir . '/pracenje/' . $id . '.php') ? pr_dekod(@file_get_contents($dir . '/pracenje/' . $id . '.php')) : null; $rok[$id] = (int)($pd['rok'] ?? 0); }
    if ($rok[$id] > 0 && $t > time() - max($dana, $rok[$id] + 15) * 86400) continue;
    if ($m[1] !== 'html') { @unlink($p); continue; }
    if (@filesize($p) < 4000) { if ($t < $granica - 365 * 86400) @unlink($p); continue; }   // već zamenjena
    $h = @file_get_contents($p);
    if ($h === false) continue;
    $tel = preg_match('/href="tel:([^"]{3,30})"/', $h, $x) ? $x[1] : '';
    $vib = preg_match('/href="viber:\/\/chat\?number=([^"]{3,30})"/', $h, $x) ? $x[1] : '';
    $bg  = strpos($h, 'PERGOLAS.BG') !== false;
    $e   = function ($v) { return htmlspecialchars($v, ENT_QUOTES); };
    $n   = $bg ? ['Офертата е изтекла', 'Цените и условията може да са променени. Обадете се или ни пишете — ще Ви изпратим нова оферта.', 'Обади се', 'Viber съобщение']
               : ['Ova ponuda je istekla', 'Cene i uslovi su se možda promenili. Pozovite nas ili nam pišite — poslaćemo Vam novu ponudu.', 'Pozovi', 'Viber poruka'];
    $kratka = '<!DOCTYPE html><html lang="' . ($bg ? 'bg' : 'sr') . '"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      . '<meta name="robots" content="noindex,nofollow"><title>AG GROUP — ' . $n[0] . '</title><style>'
      . 'body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f4f5f7;color:#16213a;text-align:center}'
      . 'header{background:#14213d;color:#fff;padding:18px;font-weight:800;font-size:19px;letter-spacing:.5px}'
      . 'main{max-width:440px;margin:0 auto;padding:44px 22px}h1{font-size:22px;margin:0 0 12px}p{color:#6b7280;line-height:1.55;margin:0 0 26px}'
      . 'a{display:block;padding:14px;border-radius:11px;text-decoration:none;font-weight:800;margin-top:10px;color:#fff;background:#14213d}a.v{background:#c8944e}'
      . '</style></head><body><header>AG GROUP</header><main><h1>' . $n[0] . '</h1><p>' . $n[1] . '</p>'
      . ($tel !== '' ? '<a href="tel:' . $e($tel) . '">' . $n[2] . ' ' . $e($tel) . '</a>' : '')
      . ($vib !== '' ? '<a class="v" href="viber://chat?number=' . $e($vib) . '">' . $n[3] . '</a>' : '')
      . '</main></body></html>';
    if (@file_put_contents($p, $kratka) !== false) @touch($p, $t);   // datum ostaje — da se zna kad je ponuda napravljena
  }
  // odgovori kupaca ostaju u programu 12 meseci od poslednje aktivnosti (i posle isteka linka)
  foreach ((@glob($dir . '/pracenje/*.php') ?: []) as $f) {
    if (preg_match('/\/[0-9a-f]{12}\.php$/', $f) && @filemtime($f) < time() - 365 * 86400) @unlink($f);
  }
}

/* Zahtev sa stranice ponude: vraća putanju fajla praćenja ili prekida (bot, nepoznata ili istekla ponuda) */
function pr_sa_ponude($b) {
  $id = is_string($b['id'] ?? null) ? $b['id'] : '';
  $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
  if (!preg_match('/^[0-9a-f]{12}$/', $id) || $ua === '' || preg_match('/bot|crawl|spider|preview|facebookexternalhit|headless|lighthouse|curl|wget|python/i', $ua)) exit;
  $dir = ponude_dir();
  $h = $dir . '/' . $id . '.html';
  if (!is_file($h) || @filesize($h) < 4000) exit;            // nema je ili je istekla
  $f = $dir . '/pracenje/' . $id . '.php';
  if (!is_file($f)) exit;                                    // ponuda napravljena pre v79
  return $f;
}
/* ime, broj, sistem, mera i cena za poruku — starije ponude (v79–v81) imaju samo broj i kratak opis */
function pr_ko($d) { return trim(($d['ime'] ?? '') !== '' ? $d['ime'] . ', ' . ($d['tel'] ?? '') : ($d['tel'] ?? ''), ', '); }

/* Kupac je otvorio ponudu — poziva je sama stranica ponude, bez šifre.
   Broji se novo otvaranje tek ako isti pregledač nije gledao ponudu poslednjih 30 minuta.
   Najviše 20 poruka dnevno po ponudi (zaštita od zloupotrebe). */
if (($_GET['action'] ?? '') === 'otvoreno') {
  http_response_code(204);
  $b  = json_decode(file_get_contents('php://input'), true) ?: [];
  $f  = pr_sa_ponude($b);
  $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
  $fp = @fopen($f, 'c+'); if (!$fp) exit;
  flock($fp, LOCK_EX);
  $d = pr_dekod(stream_get_contents($fp)) ?: ['tel' => '', 'opis' => '', 'n' => 0, 'v' => [], 'tg' => []];
  $v = substr(preg_replace('/[^a-z0-9]/', '', strtolower((string)($b['v'] ?? ''))), 0, 40);
  $k = $v !== '' ? $v : substr(sha1(($_SERVER['REMOTE_ADDR'] ?? '') . $ua), 0, 16);
  $sad = time();
  $novo = !isset($d['v'][$k]) || $sad - (int)$d['v'][$k] >= 1800;
  $d['v'][$k] = $sad;
  if (count($d['v']) > 60) { arsort($d['v']); $d['v'] = array_slice($d['v'], 0, 60, true); }
  $poruka = '';
  if ($novo) {
    $d['n'] = (int)($d['n'] ?? 0) + 1;
    if ($d['n'] === 3) {   // na Telegram samo jednom: kad kupac otvori ponudu treći put
      $ko = pr_ko($d);
      $poruka = '🔥 Ponudu otvorio 3. put: ' . ($ko !== '' ? $ko : 'kupac bez broja') . "\n"
              . (isset($d['sistem']) ? trim($d['sistem'] . ' ' . $d['dim']) . ' · ' . $d['cena'] . "\n" . $d['url'] : $d['opis']);
    }
  }
  ftruncate($fp, 0); rewind($fp); fwrite($fp, pr_kod($d)); fflush($fp);
  flock($fp, LOCK_UN); fclose($fp);
  if ($poruka !== '') tg_posalji($poruka);
  exit;
}

/* Kupac je kliknuo odgovor ispod cene („Šta mislite o ponudi?").
   Svaki odgovor se upisuje; na Telegram ide samo „U načelu mi je prihvatljivo", najviše jednom dnevno po ponudi. */
if (($_GET['action'] ?? '') === 'klik') {
  http_response_code(204);
  $b = json_decode(file_get_contents('php://input'), true) ?: [];
  $odg = ['prihvatljivo' => 'U načelu mi je prihvatljivo, možemo se čuti da dogovorimo dalje korake', 'budzet' => 'Iznad mog budžeta',
          'kasnije' => 'U redu mi je, ali radiću za par meseci', 'info' => 'Informativno sam gledao', 'pitanje' => 'Imam pitanje'];
  $k = is_string($b['k'] ?? null) ? $b['k'] : '';
  if (!isset($odg[$k])) exit;
  $f = pr_sa_ponude($b);
  $fp = @fopen($f, 'c+'); if (!$fp) exit;
  flock($fp, LOCK_EX);
  $d = pr_dekod(stream_get_contents($fp));
  if (!$d) { flock($fp, LOCK_UN); fclose($fp); exit; }
  $d['odg'] = array_slice(array_merge($d['odg'] ?? [], [[$k, time()]]), -30);
  $poruka = '';
  if ($k === 'prihvatljivo' && ($d['prih'] ?? '') !== date('Ymd')) {
    $d['prih'] = date('Ymd');
    $r = ['✅ U NAČELU PRIHVATA PONUDU'];
    if (($d['ime'] ?? '') !== '') $r[] = 'Ime: ' . $d['ime'];
    $r[] = 'Telefon: ' . (($d['tel'] ?? '') !== '' ? $d['tel'] : 'nije upisan');
    $r[] = 'Odgovor: ' . $odg[$k];
    if (isset($d['sistem'])) { $r[] = 'Sistem: ' . $d['sistem']; $r[] = 'Dimenzije: ' . $d['dim']; $r[] = 'Cena: ' . $d['cena']; $r[] = 'Ponuda: ' . $d['url']; }
    else $r[] = 'Ponuda: ' . ($d['opis'] ?? '');
    $poruka = implode("\n", $r);
  }
  ftruncate($fp, 0); rewind($fp); fwrite($fp, pr_kod($d)); fflush($fp);
  flock($fp, LOCK_UN); fclose($fp);
  if ($poruka !== '') tg_posalji($poruka);
  exit;
}

$key = $_SERVER['HTTP_X_API_KEY'] ?? '';
if (!hash_equals(API_KEY, $key)) {
  http_response_code(401);
  out(false, null, 'Pogrešna šifra za sinhronizaciju.');
}

/* Troškovi i marža za preporučenu cenu — fajl cene-podaci.php pored api.php (nije na GitHub-u) */
if (($_GET['action'] ?? '') === 'prep') {
  $f = __DIR__ . '/cene-podaci.php';
  if (!is_file($f)) out(false, null, 'Na serveru nema fajla cene-podaci.php.');
  $d = include $f;
  if (!is_array($d) || empty($d['mat']) || empty($d['p'])) out(false, null, 'Fajl cene-podaci.php nije ispravan.');
  out(true, $d);
}

/* Broj kupca upisan posle pravljenja linka — da poruka na Telegramu ima pravi broj */
if (($_GET['action'] ?? '') === 'pracenje') {
  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  if (!preg_match('/([0-9a-f]{12})\.html/', (string)($body['url'] ?? ''), $m)) out(false, null, 'Nepoznata ponuda.');
  $f = ponude_dir() . '/pracenje/' . $m[1] . '.php';
  if (!is_file($f)) out(true, null);
  $fp = @fopen($f, 'c+'); if (!$fp) out(false, null, 'Ne mogu da otvorim fajl praćenja.');
  flock($fp, LOCK_EX);
  $d = pr_dekod(stream_get_contents($fp));
  if ($d) { $d['tel'] = pr_tel($body['tel'] ?? ''); ftruncate($fp, 0); rewind($fp); fwrite($fp, pr_kod($d)); fflush($fp); }
  flock($fp, LOCK_UN); fclose($fp);
  out(true, null);
}

/* Odgovori kupaca — za program: svaka ponuda sa praćenjem, poslednji odgovor i broj otvaranja, najnovije gore */
if (($_GET['action'] ?? '') === 'odgovori') {
  $dir = ponude_dir(); $L = [];
  $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
  $base = defined('PONUDE_URL') ? rtrim(PONUDE_URL, '/') : $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? '') . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/') . '/ponude';
  foreach ((@glob($dir . '/pracenje/*.php') ?: []) as $f) {
    $id = basename($f, '.php');
    if (!preg_match('/^[0-9a-f]{12}$/', $id)) continue;
    $d = pr_dekod(@file_get_contents($f));
    if (!$d) continue;
    $h = $dir . '/' . $id . '.html';
    $nap = is_file($h) ? (int)@filemtime($h) : 0;
    $odg = $d['odg'] ?? []; $po = $odg ? end($odg) : null;
    $vid = !empty($d['v']) ? max(array_map('intval', $d['v'])) : 0;
    $L[] = ['id' => $id, 'url' => $d['url'] ?? ($base . '/' . $id . '.html'), 'ime' => $d['ime'] ?? '', 'tel' => $d['tel'] ?? '',
            'sistem' => $d['sistem'] ?? '', 'dim' => $d['dim'] ?? '', 'cena' => $d['cena'] ?? '', 'opis' => $d['opis'] ?? '',
            'n' => (int)($d['n'] ?? 0), 'odg' => $po, 'napravljena' => $nap, 'istekla' => !is_file($h) || @filesize($h) < 4000,
            'otv' => $vid, 'pis' => $d['pis'] ?? [], 'poslednje' => max($nap, $vid, $po ? (int)$po[1] : 0)];
  }
  usort($L, function ($a, $b) { return $b['poslednje'] - $a['poslednje']; });
  out(true, array_slice($L, 0, 500));
}

/* Šta smo poslali kupcu (spremna poruka, korak scenarija, „odgovorio", „pozvao sam") — da se vidi na svim uređajima */
if (($_GET['action'] ?? '') === 'pisali') {
  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  $id = (string)($body['id'] ?? ''); $k = (string)($body['k'] ?? '');
  if (!preg_match('/^[0-9a-f]{12}$/', $id) || !preg_match('/^[a-z0-9]{1,20}$/', $k)) out(false, null, 'Neispravan zahtev.');
  $f = ponude_dir() . '/pracenje/' . $id . '.php';
  if (!is_file($f)) out(false, null, 'Nema te ponude.');
  $fp = @fopen($f, 'c+'); if (!$fp) out(false, null, 'Ne mogu da otvorim fajl praćenja.');
  flock($fp, LOCK_EX);
  $d = pr_dekod(stream_get_contents($fp));
  if ($d) { $d['pis'] = array_slice(array_merge($d['pis'] ?? [], [[$k, time()]]), -40); ftruncate($fp, 0); rewind($fp); fwrite($fp, pr_kod($d)); fflush($fp); }
  flock($fp, LOCK_UN); fclose($fp);
  out(true, null);
}

/* Objavljivanje ponude kao veb stranice — ne zahteva bazu */
if (($_GET['action'] ?? '') === 'publish') {
  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  $html = $body['html'] ?? '';
  if (!is_string($html) || strlen($html) < 100) out(false, null, 'Prazan sadržaj ponude.');
  if (strlen($html) > 8 * 1024 * 1024) out(false, null, 'Ponuda je prevelika (preko 8 MB).');
  $dir = ponude_dir();
  if (!is_dir($dir) && !@mkdir($dir, 0755, true)) out(false, null, 'Ne mogu da napravim folder ponude/. Napravite ga ručno u File Manager-u.');
  // prazan index.html — da se spisak ponuda ne može izlistati ako server prikazuje sadržaj foldera
  if (!file_exists($dir . '/index.html')) { @file_put_contents($dir . '/index.html', ''); @chmod($dir . '/index.html', 0644); }
  $token = bin2hex(random_bytes(6));
  if (defined('PONUDE_URL')) {
    $urlBase = rtrim(PONUDE_URL, '/');
  } else {
    $scheme  = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $urlBase = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? '')
             . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/') . '/ponude';
  }
  // slika za pregled linka (Viber, WhatsApp) — fotografija modela sa uređaja, umanjena
  $og = '';
  $img = $body['img'] ?? '';
  if (is_string($img) && preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $img, $m)) {
    $bin = base64_decode($m[2], true);
    if ($bin !== false && strlen($bin) <= 3 * 1024 * 1024 && @getimagesizefromstring($bin)) {
      $ext = $m[1] === 'jpeg' ? 'jpg' : $m[1];
      if (@file_put_contents($dir . '/' . $token . '.' . $ext, $bin) !== false) {
        @chmod($dir . '/' . $token . '.' . $ext, 0644);
        $og = $urlBase . '/' . $token . '.' . $ext;
      }
    }
  }
  $html = str_replace('__OG_IMAGE__', htmlspecialchars($og, ENT_QUOTES), $html);
  // adresa na koju stranica ponude javlja da je otvorena (ovaj api.php)
  $api = defined('PRACENJE_URL') ? PRACENJE_URL
       : ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? '') . ($_SERVER['SCRIPT_NAME'] ?? '/api.php');
  $html = str_replace('__PRACENJE__', addslashes($api), $html);
  $file  = $dir . '/' . $token . '.html';
  if (@file_put_contents($file, $html) === false) out(false, null, 'Upis nije uspeo — proverite dozvole foldera ponude/ (treba 0755).');
  @chmod($file, 0644);
  $pr = is_array($body['pr'] ?? null) ? $body['pr'] : [];
  $pt = function ($k, $n) use ($pr) { return mb_substr(trim((string)($pr[$k] ?? '')), 0, $n); };
  @file_put_contents(pr_fajl($dir, $token), pr_kod(['tel' => pr_tel($pr['tel'] ?? ''), 'ime' => $pt('ime', 80), 'opis' => $pt('opis', 120),
    'sistem' => $pt('sistem', 120), 'dim' => $pt('dim', 120), 'cena' => $pt('cena', 120), 'url' => $urlBase . '/' . $token . '.html',
    'rok' => max(0, min(90, (int)($pr['rok'] ?? 0))), 'n' => 0, 'v' => [], 'tg' => []]));
  try { ponude_cisti($dir); } catch (Throwable $e) {}   // čišćenje nikad ne sme da omete objavu
  out(true, ['url' => $urlBase . '/' . $token . '.html']);
}

try {
  $pdo = new PDO(
    'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
    DB_USER, DB_PASS,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
  );
  $pdo->exec("CREATE TABLE IF NOT EXISTS projects(
    id BIGINT PRIMARY KEY,
    name VARCHAR(190) NOT NULL,
    date VARCHAR(20) NOT NULL DEFAULT '',
    data LONGTEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
} catch (Exception $e) {
  http_response_code(500);
  out(false, null, 'Baza nedostupna: ' . $e->getMessage());
}

$action = $_GET['action'] ?? '';
$body = json_decode(file_get_contents('php://input'), true) ?: [];

switch ($action) {
  case 'list':
    $rows = $pdo->query("SELECT id,name,date,data FROM projects ORDER BY updated_at DESC")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$r) { $r['id'] = 0 + $r['id']; $r['data'] = json_decode($r['data'], true); }
    out(true, $rows);

  case 'save':
    if (empty($body['id']) || !isset($body['name']) || !isset($body['data'])) out(false, null, 'Nepotpuni podaci.');
    $st = $pdo->prepare("INSERT INTO projects(id,name,date,data) VALUES(?,?,?,?)
      ON DUPLICATE KEY UPDATE name=VALUES(name), date=VALUES(date), data=VALUES(data)");
    $st->execute([
      $body['id'],
      mb_substr(trim($body['name']), 0, 190),
      mb_substr($body['date'] ?? '', 0, 20),
      json_encode($body['data'], JSON_UNESCAPED_UNICODE)
    ]);
    out(true);

  case 'delete':
    if (empty($body['id'])) out(false, null, 'Nedostaje id.');
    $pdo->prepare("DELETE FROM projects WHERE id=?")->execute([$body['id']]);
    out(true);

  default:
    out(false, null, 'Nepoznata akcija.');
}
