<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $userId = api_user_id();
    try {
        $statement = api_db()->prepare('SELECT id, name, pattern, is_builtin FROM rhythm_presets WHERE is_builtin = 1 OR user_id = ? ORDER BY is_builtin DESC, name ASC');
        $statement->execute([$userId]);
        $presets = $statement->fetchAll();
        foreach ($presets as &$preset) {
            $preset['id'] = (int)$preset['id'];
            $preset['is_builtin'] = (bool)$preset['is_builtin'];
            $preset['pattern'] = json_decode($preset['pattern'], true, 32);
        }
        unset($preset);
        api_json(200, ['presets' => $presets]);
    } catch (Throwable $error) {
        api_log_failure('load presets', $error);
    }
}

api_method('POST');
$userId = api_user_id();
$body = api_body();
$name = trim((string)($body['name'] ?? ''));
$pattern = $body['pattern'] ?? null;
if ($name === '' || strlen($name) > 100) {
    api_json(422, ['error' => 'Preset name is required and must be 100 characters or fewer.']);
}
if (!is_array($pattern)) {
    api_json(422, ['error' => 'Preset pattern must be a JSON object.']);
}
$encoded = json_encode($pattern, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
if ($encoded === false || strlen($encoded) > 100000) {
    api_json(422, ['error' => 'Preset data is invalid or too large.']);
}
try {
    $statement = api_db()->prepare('INSERT INTO rhythm_presets (user_id, name, pattern, is_builtin) VALUES (?, ?, ?, 0)');
    $statement->execute([$userId, $name, $encoded]);
    api_json(201, ['ok' => true, 'id' => (int)api_db()->lastInsertId()]);
} catch (Throwable $error) {
    api_log_failure('save preset', $error);
}
