<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function out($d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $m, int $code = 400): void { out(['error' => $m], $code); }

session_set_cookie_params(['lifetime' => 2592000, 'httponly' => true, 'samesite' => 'Strict',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
ini_set('session.gc_maxlifetime', '2592000');
$dir = __DIR__ . '/data';
if (!is_dir("$dir/sessions")) @mkdir("$dir/sessions", 0700, true);
if (is_writable("$dir/sessions")) session_save_path("$dir/sessions");
session_start();

try {
    // نام تصادفی فایل دیتابیس تا قابل دانلود حدس‌زدنی نباشد
    $cfg = "$dir/config.php";
    if (!is_file($cfg)) file_put_contents($cfg, "<?php return 'db_" . bin2hex(random_bytes(12)) . ".sqlite';\n", LOCK_EX);
    $db = new PDO('sqlite:' . $dir . '/' . (require $cfg), null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    $db->exec("CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE, name TEXT, pass TEXT, fails INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, birth TEXT, job TEXT, source TEXT, referrer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL, rating TEXT, note TEXT, version INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS appts(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, service TEXT, design INTEGER DEFAULT 0, effect INTEGER DEFAULT 0, status TEXT NOT NULL, amount INTEGER DEFAULT 0, deposit INTEGER DEFAULT 0, method TEXT, note TEXT, by_name TEXT, version INTEGER DEFAULT 1);");

    $action = $_GET['a'] ?? '';
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    if ($post && stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) fail('درخواست نامعتبر');
    $in = $post ? (json_decode(file_get_contents('php://input'), true) ?: []) : [];
    $s = fn(string $k): string => trim((string)($in[$k] ?? ''));
    $hasUsers = (int)$db->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0;

    if ($action === 'status') out(['setup' => !$hasUsers, 'user' => $_SESSION['name'] ?? null]);

    if ($action === 'setup' && $post) {
        $db->exec('BEGIN IMMEDIATE');
        if ((int)$db->query('SELECT COUNT(*) FROM users')->fetchColumn()) fail('کاربران قبلاً ساخته شده‌اند', 403);
        $users = $in['users'] ?? [];
        if (count($users) !== 2) fail('اطلاعات دو کاربر لازم است');
        $q = $db->prepare('INSERT INTO users(username,name,pass) VALUES(?,?,?)');
        foreach ($users as $u) {
            $un = trim((string)($u['username'] ?? '')); $nm = trim((string)($u['name'] ?? '')); $pw = (string)($u['password'] ?? '');
            if ($un === '' || $nm === '' || strlen($pw) < 8) fail('نام و نام کاربری لازم است و رمز حداقل ۸ نویسه باشد');
            if ($un === trim((string)($users[0]['username'] ?? '')) && $u !== $users[0]) fail('نام کاربری دو نفر باید متفاوت باشد');
            $q->execute([$un, $nm, password_hash($pw, PASSWORD_DEFAULT)]);
        }
        $db->exec('COMMIT');
        out(['ok' => true]);
    }

    if ($action === 'login' && $post) {
        $q = $db->prepare('SELECT * FROM users WHERE username=?'); $q->execute([$s('username')]); $u = $q->fetch();
        if ($u && $u['locked_until'] > time()) fail('به‌خاطر تلاش‌های ناموفق، ۱۵ دقیقه بعد دوباره امتحان کنید', 429);
        if (!$u || !password_verify((string)($in['password'] ?? ''), $u['pass'])) {
            if ($u) { $f = $u['fails'] + 1; $db->prepare('UPDATE users SET fails=?, locked_until=? WHERE id=?')->execute([$f % 5, $f >= 5 ? time() + 900 : 0, $u['id']]); }
            fail('نام کاربری یا رمز اشتباه است', 401);
        }
        $db->prepare('UPDATE users SET fails=0 WHERE id=?')->execute([$u['id']]);
        session_regenerate_id(true); $_SESSION['name'] = $u['name'];
        out(['ok' => true]);
    }

    if (empty($_SESSION['name'])) fail('وارد شوید', 401);
    $me = $_SESSION['name'];
    if ($action === 'logout' && $post) { $_SESSION = []; session_destroy(); out(['ok' => true]); }

    if ($action === 'data') out([
        'customers' => $db->query('SELECT * FROM customers ORDER BY name')->fetchAll(),
        'appts' => $db->query('SELECT * FROM appts ORDER BY date,start')->fetchAll()]);

    if (!$post) fail('یافت نشد', 404);
    $id = (int)($in['id'] ?? 0);

    // ذخیره با کنترل نسخه: تغییر یک نفر، تغییر نفر دیگر را بی‌خبر پاک نمی‌کند
    $save = function (string $t, array $row) use ($db, $id, $in): int {
        if (!$id) {
            $db->prepare("INSERT INTO $t(" . implode(',', array_keys($row)) . ') VALUES(' . implode(',', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
            return (int)$db->lastInsertId();
        }
        $q = $db->prepare("UPDATE $t SET " . implode(',', array_map(fn($k) => "$k=?", array_keys($row))) . ',version=version+1 WHERE id=? AND version=?');
        $q->execute([...array_values($row), $id, (int)($in['version'] ?? 0)]);
        if (!$q->rowCount()) fail('این مورد را نفر دیگر تغییر داده یا حذف کرده است. پنجره را ببندید و دوباره باز کنید.', 409);
        return $id;
    };

    if ($action === 'customer') {
        $phone = $s('phone');
        if ($s('name') === '') fail('نام لازم است');
        if (!preg_match('/^09\d{9}$/', $phone)) fail('موبایل باید ۱۱ رقم باشد و با 09 شروع شود');
        $q = $db->prepare('SELECT name FROM customers WHERE phone=? AND id<>?'); $q->execute([$phone, $id]);
        if ($n = $q->fetchColumn()) fail("این شماره قبلاً برای «{$n}» ثبت شده است");
        $ref = (int)($in['referrer_id'] ?? 0);
        out(['id' => $save('customers', ['name' => $s('name'), 'phone' => $phone, 'birth' => $s('birth'), 'job' => $s('job'), 'source' => $s('source'),
            'referrer_id' => ($ref && $ref !== $id) ? $ref : null, 'rating' => $s('rating'), 'note' => $s('note')])]);
    }

    if ($action === 'appt') {
        $st = $s('status'); $amount = (int)($in['amount'] ?? 0); $dep = (int)($in['deposit'] ?? 0);
        if (!(int)($in['customer_id'] ?? 0)) fail('مشتری را انتخاب کنید');
        if (!preg_match('/^\d{4}-\d\d-\d\d$/', $s('date'))) fail('تاریخ نامعتبر است');
        foreach (['start', 'end'] as $k) if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $s($k))) fail('ساعت نامعتبر است');
        if ($s('end') <= $s('start')) fail('ساعت پایان باید بعد از شروع باشد');
        if (!in_array($st, ['رزرو', 'انجام شد', 'لغو', 'نیامد'], true)) fail('وضعیت نامعتبر است');
        if ($amount < 0 || $dep < 0) fail('مبلغ نمی‌تواند منفی باشد');
        if ($st === 'انجام شد' && ($s('service') === '' || $amount <= 0)) fail('برای «انجام شد»، نوع خدمت و مبلغ لازم است');
        $db->exec('BEGIN IMMEDIATE');
        if (empty($in['force']) && ($st === 'رزرو' || $st === 'انجام شد')) {
            $q = $db->prepare("SELECT c.name,a.start,a.end FROM appts a JOIN customers c ON c.id=a.customer_id WHERE a.date=? AND a.id<>? AND a.status IN('رزرو','انجام شد') AND a.start<? AND a.end>?");
            $q->execute([$s('date'), $id, $s('end'), $s('start')]);
            if ($o = $q->fetch()) out(['conflict' => "تداخل با وقت «{$o['name']}» از {$o['start']} تا {$o['end']}"]);
        }
        $row = ['customer_id' => (int)$in['customer_id'], 'date' => $s('date'), 'start' => $s('start'), 'end' => $s('end'), 'service' => $s('service'),
            'design' => empty($in['design']) ? 0 : 1, 'effect' => empty($in['effect']) ? 0 : 1, 'status' => $st, 'amount' => $amount, 'deposit' => $dep,
            'method' => $s('method'), 'note' => $s('note'), 'by_name' => $me];
        $new = $save('appts', $row);
        $db->exec('COMMIT');
        out(['id' => $new]);
    }

    if ($action === 'delete') {
        $t = ($in['type'] ?? '') === 'customer' ? 'customers' : 'appts';
        if ($t === 'customers') {
            $q = $db->prepare('SELECT COUNT(*) FROM appts WHERE customer_id=?'); $q->execute([$id]);
            if ($q->fetchColumn()) fail('این مشتری سابقه مراجعه دارد. اول وقت‌هایش را حذف کنید.');
        }
        $db->prepare("DELETE FROM $t WHERE id=?")->execute([$id]);
        out(['ok' => true]);
    }
    fail('یافت نشد', 404);
} catch (Throwable $e) {
    error_log((string)$e);
    fail('خطای سرور. دسترسی نوشتن پوشه data و فعال بودن pdo_sqlite را بررسی کنید.', 500);
}
