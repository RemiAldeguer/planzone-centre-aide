<?php
// API du parcours certifiant Planzone : tirage et correction de l'examen final, signature et vérification des certificats.
// Aucune donnée personnelle n'est enregistrée : le certificat (nom, date, score) voyage dans un code signé par HMAC.
// La clé de signature est créée au premier appel, hors du dossier publié (elle survit aux déploiements Git d'OVH).
//
//   POST ?action=draw   {"track":"utilisateur"}                      -> {"draw":"…","questions":["u1e2",…]}
//   POST ?action=grade  {"draw":"…","answers":{"u1e2":0,…}}           -> {"score":13,"total":15,"passed":true,"byModule":{…},"pass":"…"}
//   POST ?action=issue  {"pass":"…","name":"Camille Martin"}         -> {"code":"…","cert":{…}}
//   GET  ?action=verify&code=…                                       -> {"valid":true,"cert":{…},"expired":false}

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');

const DRAW_TTL = 3 * 3600;     // durée pour terminer un examen
const DRAW_MIN = 20;           // délai minimal entre tirage et correction (secondes)
const PASS_TTL = 24 * 3600;    // durée pour demander le certificat après réussite
const CERT_MAC_BYTES = 12;

$EXAM = require __DIR__ . '/certification-exam.php';

function out(int $status, array $data): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $status, string $error): void
{
    out($status, ['error' => $error]);
}

function key_path(): string
{
    $root = realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: dirname(__DIR__, 2);
    return dirname($root) . '/pzc-certification.key';
}

function secret(): string
{
    static $secret = null;
    if ($secret !== null) return $secret;
    $path = key_path();
    if (!is_file($path)) {
        $fh = @fopen($path, 'x');
        if ($fh) {
            fwrite($fh, bin2hex(random_bytes(32)));
            fclose($fh);
            @chmod($path, 0600);
        }
    }
    $hex = is_file($path) ? trim((string) file_get_contents($path)) : '';
    if (strlen($hex) !== 64 || !ctype_xdigit($hex)) fail(500, 'key_unavailable');
    return $secret = hex2bin($hex);
}

function b64e(string $s): string
{
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

function b64d(string $s): ?string
{
    if ($s === '' || preg_match('/[^A-Za-z0-9_-]/', $s)) return null;
    $s = strtr($s, '-_', '+/');
    $s .= str_repeat('=', (4 - strlen($s) % 4) % 4);
    $r = base64_decode($s, true);
    return $r === false ? null : $r;
}

function sign(string $kind, array $payload, int $bytes = 32): string
{
    $body = b64e(json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return $body . '.' . b64e(substr(hash_hmac('sha256', $kind . '|' . $body, secret(), true), 0, $bytes));
}

function unsign(string $kind, $token, int $bytes = 32): ?array
{
    if (!is_string($token) || strlen($token) > 4000) return null;
    $parts = explode('.', $token);
    if (count($parts) !== 2) return null;
    $mac = b64d($parts[1]);
    if ($mac === null) return null;
    $expected = substr(hash_hmac('sha256', $kind . '|' . $parts[0], secret(), true), 0, $bytes);
    if (!hash_equals($expected, $mac)) return null;
    $json = b64d($parts[0]);
    $data = $json === null ? null : json_decode($json, true);
    return is_array($data) ? $data : null;
}

function body(): array
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(405, 'method');
    $raw = file_get_contents('php://input', false, null, 0, 20000);
    $data = json_decode((string) $raw, true);
    if (!is_array($data)) fail(400, 'body');
    return $data;
}

function today(): DateTimeImmutable
{
    return new DateTimeImmutable('now', new DateTimeZone('Europe/Paris'));
}

$action = $_GET['action'] ?? '';

if ($action === 'draw') {
    $in = body();
    $trackId = (string) ($in['track'] ?? '');
    $track = $EXAM['tracks'][$trackId] ?? null;
    if (!$track) fail(400, 'track');
    $ids = [];
    foreach ($track['modules'] as $questions) {
        $keys = array_keys($questions);
        shuffle($keys);
        $ids = array_merge($ids, array_slice($keys, 0, $track['perModule']));
    }
    shuffle($ids);
    out(200, ['draw' => sign('draw', ['t' => $trackId, 'q' => $ids, 'iat' => time()]), 'questions' => $ids]);
}

if ($action === 'grade') {
    $in = body();
    $draw = unsign('draw', $in['draw'] ?? null);
    if (!$draw) fail(400, 'draw');
    $age = time() - (int) $draw['iat'];
    if ($age > DRAW_TTL) fail(410, 'expired');
    if ($age < DRAW_MIN) fail(429, 'too_fast');
    $track = $EXAM['tracks'][$draw['t']] ?? null;
    if (!$track) fail(400, 'track');
    $answers = is_array($in['answers'] ?? null) ? $in['answers'] : [];
    $score = 0;
    $byModule = [];
    foreach ($draw['q'] as $qid) {
        foreach ($track['modules'] as $moduleId => $questions) {
            if (!array_key_exists($qid, $questions)) continue;
            $byModule[$moduleId] = $byModule[$moduleId] ?? ['ok' => 0, 'n' => 0];
            $byModule[$moduleId]['n']++;
            if (isset($answers[$qid]) && is_int($answers[$qid]) && $answers[$qid] === $questions[$qid]) {
                $byModule[$moduleId]['ok']++;
                $score++;
            }
        }
    }
    $total = count($draw['q']);
    $passed = $score >= $track['threshold'];
    $res = ['score' => $score, 'total' => $total, 'threshold' => $track['threshold'], 'passed' => $passed, 'byModule' => $byModule];
    if ($passed) $res['pass'] = sign('pass', ['t' => $draw['t'], 's' => $score, 'm' => $total, 'iat' => time()]);
    out(200, $res);
}

if ($action === 'issue') {
    $in = body();
    $pass = unsign('pass', $in['pass'] ?? null);
    if (!$pass) fail(400, 'pass');
    if (time() - (int) $pass['iat'] > PASS_TTL) fail(410, 'expired');
    $name = trim(preg_replace('/\s+/u', ' ', (string) ($in['name'] ?? '')) ?? '');
    if (!preg_match('/^[\p{L}\p{M}][\p{L}\p{M}\'’ .\-]{1,79}$/u', $name)) fail(400, 'name');
    $date = today();
    $cert = [
        'v' => 1,
        't' => $pass['t'],
        'n' => $name,
        'd' => $date->format('Y-m-d'),
        'x' => $date->modify('+' . (int) $EXAM['validityYears'] . ' years')->format('Y-m-d'),
        's' => $pass['s'],
        'm' => $pass['m'],
    ];
    out(200, ['code' => sign('cert', $cert, CERT_MAC_BYTES), 'cert' => $cert]);
}

if ($action === 'verify') {
    $cert = unsign('cert', $_GET['code'] ?? null, CERT_MAC_BYTES);
    if (!$cert || !isset($EXAM['tracks'][$cert['t'] ?? ''])) out(200, ['valid' => false]);
    out(200, ['valid' => true, 'cert' => $cert, 'expired' => today()->format('Y-m-d') > $cert['x']]);
}

fail(404, 'action');
