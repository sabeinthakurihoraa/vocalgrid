<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
api_method('POST');
$userId = api_user_id();
$body = api_body();
$id = $body['id'] ?? null;

if (!is_int($id) && !(is_string($id) && ctype_digit($id))) {
    api_json(422, ['error' => 'A valid project ID is required.']);
}
try {
    $statement = api_db()->prepare('DELETE FROM songs WHERE id = ? AND user_id = ?');
    $statement->execute([(int)$id, $userId]);
    if ($statement->rowCount() === 0) {
        api_json(404, ['error' => 'Project not found.']);
    }
    api_json(200, ['ok' => true]);
} catch (Throwable $error) {
    api_log_failure('delete song', $error);
}
