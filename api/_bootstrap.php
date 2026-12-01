<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

ini_set('session.use_strict_mode', '1');
session_set_cookie_params([
    'httponly' => true,
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'samesite' => 'Strict',
    'path' => '/',
]);
session_start();

function api_json(int $status, array $payload): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function api_method(string $method): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        header('Allow: ' . $method);
        api_json(405, ['error' => 'Method not allowed.']);
    }
}

function api_body(): array
{
    $length = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($length > 1048576) {
        api_json(413, ['error' => 'Request body is too large.']);
    }
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '', true, 64);
    if (!is_array($data)) {
        api_json(400, ['error' => 'Request body must be a JSON object.']);
    }
    return $data;
}

function api_db(): PDO
{
    try {
        return db_connection();
    } catch (Throwable $error) {
        error_log('VocalGrid database connection failed: ' . $error->getMessage());
        api_json(503, ['error' => 'Cloud storage is unavailable. Check the database configuration.']);
    }
}

function api_user_id(): int
{
    if (empty($_SESSION['user_id']) || !is_numeric($_SESSION['user_id'])) {
        api_json(401, ['error' => 'Sign in to use cloud storage.']);
    }
    return (int)$_SESSION['user_id'];
}

function api_log_failure(string $operation, Throwable $error): never
{
    error_log('VocalGrid ' . $operation . ' failed: ' . $error->getMessage());
    api_json(500, ['error' => 'The request could not be completed. Please try again.']);
}
