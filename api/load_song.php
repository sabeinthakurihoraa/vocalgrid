<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
api_method('GET');
$userId = api_user_id();

try {
    $pdo = api_db();
    $id = $_GET['id'] ?? null;
    if ($id === null) {
        $statement = $pdo->prepare('SELECT id, title, updated_at FROM songs WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100');
        $statement->execute([$userId]);
        $songs = $statement->fetchAll();
        foreach ($songs as &$song) {
            $song['id'] = (int)$song['id'];
        }
        unset($song);
        api_json(200, ['songs' => $songs]);
    }
    if (!ctype_digit((string)$id) || (int)$id < 1) {
        api_json(422, ['error' => 'Invalid project ID.']);
    }
    $statement = $pdo->prepare('SELECT id, title, data, updated_at FROM songs WHERE id = ? AND user_id = ? LIMIT 1');
    $statement->execute([(int)$id, $userId]);
    $song = $statement->fetch();
    if (!$song) {
        api_json(404, ['error' => 'Project not found.']);
    }
    $song['id'] = (int)$song['id'];
    $song['data'] = json_decode($song['data'], true, 64);
    if (is_array($song['data']) && is_array($song['data']['sections'] ?? null)) {
        $stepsPerBar = max(1, (int)($song['data']['stepsPerBar'] ?? 16));
        foreach ($song['data']['sections'] as &$section) {
            if (!is_array($section)) {
                continue;
            }
            if (!is_array($section['lines'] ?? null) || count($section['lines']) === 0) {
                $legacySteps = is_array($section['steps'] ?? null) ? $section['steps'] : [];
                $section['lines'] = [[
                    'lineIndex' => 0,
                    'steps' => $legacySteps,
                    'pickupSteps' => [],
                    'rhymeTag' => $section['rhyme'] ?? '',
                    'barCount' => max(1, (int)ceil(count($legacySteps) / $stepsPerBar)),
                ]];
                unset($section['steps'], $section['rhyme']);
            }
            foreach ($section['lines'] as &$line) {
                if (!is_array($line)) {
                    continue;
                }
                $line['pickupSteps'] = is_array($line['pickupSteps'] ?? null) ? $line['pickupSteps'] : [];
            }
            unset($line);
        }
        unset($section);
    }
    api_json(200, ['song' => $song]);
} catch (Throwable $error) {
    api_log_failure('load song', $error);
}
