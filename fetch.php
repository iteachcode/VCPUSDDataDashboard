<?php
/**
 * fetch.php — the small server-side helper for the Feeds reader.
 *
 * Browsers refuse to read most RSS feeds and web pages from another site
 * (CORS), so the app asks this script to fetch them instead:
 *
 *     fetch.php?url=https://example.com/feed
 *
 * It returns the page as UTF-8 plain text. It refuses private/internal
 * addresses so it can't be used to poke around your server's network.
 * Needs PHP 7.4+ with the curl extension (standard on most hosts).
 */

const MAX_BYTES     = 6291456; // 6 MB
const TIMEOUT       = 15;      // seconds
const MAX_REDIRECTS = 5;
const USER_AGENT    = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header("Content-Security-Policy: sandbox; default-src 'none'");
header('Referrer-Policy: no-referrer');

function fail(int $status, string $msg): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $msg]);
    exit;
}

if (!function_exists('curl_init')) {
    fail(500, 'The PHP curl extension is not enabled on this server.');
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    fail(405, 'GET only.');
}

// Browsers tell us where a request came from. Refuse requests made by
// pages on other websites, so they can't use your server as their proxy.
$fetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
if ($fetchSite !== '' && $fetchSite !== 'same-origin' && $fetchSite !== 'none') {
    fail(403, 'Forbidden.');
}

$url = isset($_GET['url']) ? trim((string) $_GET['url']) : '';
if ($url === '' || strlen($url) > 4096) {
    fail(400, 'Missing link.');
}

function is_public_ip(string $ip): bool
{
    return (bool) filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
}

/** Returns a public IP for the host, or null if it doesn't resolve or any address is private. */
function resolve_public(string $host): ?string
{
    $h = trim($host, '[]');
    if (filter_var($h, FILTER_VALIDATE_IP)) {
        return is_public_ip($h) ? $h : null;
    }
    $ips = @gethostbynamel($h) ?: [];
    if (!$ips && function_exists('dns_get_record')) {
        $records = @dns_get_record($h, DNS_AAAA) ?: [];
        foreach ($records as $r) {
            if (!empty($r['ipv6'])) {
                $ips[] = $r['ipv6'];
            }
        }
    }
    if (!$ips) {
        return null;
    }
    foreach ($ips as $ip) {
        if (!is_public_ip($ip)) {
            return null;
        }
    }
    return $ips[0];
}

function absolutize(string $rel, string $base): string
{
    if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $rel)) {
        return $rel;
    }
    $b = parse_url($base);
    $scheme = $b['scheme'] ?? 'https';
    if (strpos($rel, '//') === 0) {
        return $scheme . ':' . $rel;
    }
    $origin = $scheme . '://' . ($b['host'] ?? '') . (isset($b['port']) ? ':' . $b['port'] : '');
    if (strpos($rel, '/') === 0) {
        return $origin . $rel;
    }
    $path = $b['path'] ?? '/';
    $dir = substr($path, 0, strrpos($path, '/') + 1);
    if (strpos($rel, '?') === 0) {
        return $origin . $path . $rel;
    }
    return $origin . $dir . $rel;
}

function header_safe(string $v): string
{
    return preg_replace_callback('/[^\x21-\x7E]/', function ($m) {
        return rawurlencode($m[0]);
    }, $v);
}

$current = $url;
for ($hop = 0; $hop <= MAX_REDIRECTS; $hop++) {
    $parts = parse_url($current);
    if (!$parts || !isset($parts['scheme'], $parts['host'])) {
        fail(400, 'That link isn’t valid.');
    }
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        fail(400, 'Only http and https links are supported.');
    }
    $port = (int) ($parts['port'] ?? ($scheme === 'https' ? 443 : 80));
    if (!in_array($port, [80, 443, 8080, 8443], true)) {
        fail(400, 'That port isn’t allowed.');
    }
    $host = $parts['host'];
    $ip = resolve_public($host);
    if ($ip === null) {
        fail(400, 'Couldn’t find that site.');
    }

    $body = '';
    $headers = [];
    $tooBig = false;
    $opts = [
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT        => TIMEOUT,
        CURLOPT_ENCODING       => '',
        CURLOPT_USERAGENT      => USER_AGENT,
        CURLOPT_HTTPHEADER     => [
            'Accept: application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5',
            'Accept-Language: en-US,en;q=0.9',
        ],
        CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$headers) {
            if (stripos($line, 'HTTP/') === 0) {
                $headers = [];
            }
            $p = strpos($line, ':');
            if ($p !== false) {
                $headers[strtolower(trim(substr($line, 0, $p)))] = trim(substr($line, $p + 1));
            }
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => function ($ch, $chunk) use (&$body, &$tooBig) {
            $body .= $chunk;
            if (strlen($body) > MAX_BYTES) {
                $tooBig = true;
                return 0;
            }
            return strlen($chunk);
        },
    ];
    // Pin the connection to the address we checked (stops DNS tricks).
    if (!filter_var(trim($host, '[]'), FILTER_VALIDATE_IP)) {
        $pinned = strpos($ip, ':') !== false ? "[$ip]" : $ip;
        $opts[CURLOPT_RESOLVE] = [$host . ':' . $port . ':' . $pinned];
    }

    $ch = curl_init($current);
    curl_setopt_array($ch, $opts);
    $ok = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    if ($tooBig) {
        fail(502, 'That page is too large.');
    }
    if ($ok === false) {
        fail(502, 'Couldn’t reach the site' . ($err ? " ($err)" : '') . '.');
    }
    if ($status >= 300 && $status < 400 && !empty($headers['location'])) {
        $current = absolutize($headers['location'], $current);
        continue;
    }
    if ($status < 200 || $status >= 300) {
        fail(502, "The site answered with an error ($status).");
    }

    // Convert to UTF-8 (the browser always reads our answer as UTF-8).
    $ctype = $headers['content-type'] ?? '';
    $charset = '';
    if (preg_match('/charset=["\']?([\w.:-]+)/i', $ctype, $m)) {
        $charset = $m[1];
    }
    if (strncmp($body, "\xEF\xBB\xBF", 3) === 0) {
        $body = substr($body, 3);
        $charset = 'utf-8';
    }
    if ($charset === '') {
        $head = substr($body, 0, 2048);
        if (preg_match('/<\?xml[^>]+encoding=["\']([\w.:-]+)/i', $head, $m)
            || preg_match('/<meta[^>]+charset=["\']?([\w.:-]+)/i', $head, $m)) {
            $charset = $m[1];
        }
    }
    $cs = strtolower($charset);
    if ($cs !== '' && $cs !== 'utf-8' && $cs !== 'utf8') {
        $converted = false;
        try {
            if (function_exists('mb_convert_encoding')) {
                $converted = @mb_convert_encoding($body, 'UTF-8', $charset);
            } elseif (function_exists('iconv')) {
                $converted = @iconv($charset, 'UTF-8//IGNORE', $body);
            }
        } catch (Throwable $e) {
            $converted = false;
        }
        if (is_string($converted)) {
            $body = $converted;
            $body = preg_replace('/(<\?xml[^>]+encoding=["\'])[\w.:-]+/i', '${1}UTF-8', $body, 1);
        }
    }

    header('Content-Type: text/plain; charset=utf-8');
    header('X-Final-Url: ' . header_safe($current));
    header('X-Upstream-Type: ' . header_safe($ctype));
    echo $body;
    exit;
}

fail(502, 'Too many redirects.');
