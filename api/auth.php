<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $user = null;
    if (!empty($_SESSION['user_id'])) {
        try {
            $query = api_db()->prepare('SELECT id, name, email FROM users WHERE id = ?');
            $query->execute([(int)$_SESSION['user_id']]);
            $user = $query->fetch() ?: null;
            if ($user) {
                $user['id'] = (int)$user['id'];
            } else {
                unset($_SESSION['user_id']);
            }
        } catch (Throwable $error) {
            api_log_failure('session lookup', $error);
        }
    }
    api_json(200, ['user' => $user]);
}

api_method('POST');
$body = api_body();
$action = $body['action'] ?? '';

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], '', $params['secure'], $params['httponly']);
    }
    session_destroy();
    api_json(200, ['ok' => true]);
}

if (!in_array($action, ['register', 'login'], true)) {
    api_json(400, ['error' => 'Choose a valid authentication action.']);
}

$email = strtolower(trim((string)($body['email'] ?? '')));
$password = (string)($body['password'] ?? '');
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
    api_json(422, ['error' => 'Enter a valid email address.']);
}
if (strlen($password) < 8 || strlen($password) > 128) {
    api_json(422, ['error' => 'Password must be between 8 and 128 characters.']);
}

try {
    $pdo = api_db();
    if ($action === 'register') {
        $name = trim((string)($body['name'] ?? ''));
        if ($name === '' || strlen($name) > 80) {
            api_json(422, ['error' => 'Name is required and must be 80 characters or fewer.']);
        }
        $statement = $pdo->prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
        try {
            $statement->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') {
                api_json(409, ['error' => 'An account already uses that email address.']);
            }
            throw $error;
        }
        $userId = (int)$pdo->lastInsertId();
    } else {
        $statement = $pdo->prepare('SELECT id, name, email, password_hash FROM users WHERE email = ? LIMIT 1');
        $statement->execute([$email]);
        $account = $statement->fetch();
        if (!$account || !password_verify($password, $account['password_hash'])) {
            api_json(401, ['error' => 'Email or password is incorrect.']);
        }
        $userId = (int)$account['id'];
        $name = $account['name'];
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
    api_json(200, ['user' => ['id' => $userId, 'name' => $name, 'email' => $email]]);
} catch (Throwable $error) {
    api_log_failure('authentication', $error);
}
