<?php
declare(strict_types=1);

function db_connection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('VOCALGRID_DB_HOST') ?: '127.0.0.1';
    $name = getenv('VOCALGRID_DB_NAME') ?: 'vocalgrid';
    $user = getenv('VOCALGRID_DB_USER') ?: 'root';
    $password = getenv('VOCALGRID_DB_PASSWORD') ?: '';
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $host, $name);
    $pdo = new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}
