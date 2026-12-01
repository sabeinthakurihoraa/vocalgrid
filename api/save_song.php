<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';
api_method('POST');
$userId = api_user_id();
$body = api_body();
$title = trim((string)($body['title'] ?? ''));
$data = $body['data'] ?? null;

if ($title === '' || strlen($title) > 160) {
    api_json(422, ['error' => 'Title is required and must be 160 characters or fewer.']);
}
if (!is_array($data)) {
    api_json(422, ['error' => 'Session data must be a JSON object.']);
}
$sections = is_array($data['sections'] ?? null) ? $data['sections'] : [];
$stepsPerBar = max(1, (int)($data['stepsPerBar'] ?? 16));
foreach ($sections as $sectionIndex => &$section) {
    if (!is_array($section)) {
        continue;
    }
    if (!is_array($section['lines'] ?? null) || count($section['lines']) === 0) {
        $legacySteps = is_array($section['steps'] ?? null) ? $section['steps'] : [];
        $section['lines'] = [[
            'id' => 'legacy-' . $sectionIndex,
            'lineIndex' => 0,
            'steps' => $legacySteps,
            'pickupSteps' => [],
            'rhymeTag' => $section['rhyme'] ?? '',
            'barCount' => max(1, (int)ceil(count($legacySteps) / $stepsPerBar)),
        ]];
        unset($section['steps'], $section['rhyme']);
    }
    foreach ($section['lines'] as $lineIndex => &$line) {
        if (!is_array($line)) {
            continue;
        }
        $line['lineIndex'] = $lineIndex;
        $line['pickupSteps'] = is_array($line['pickupSteps'] ?? null) ? $line['pickupSteps'] : [];
        $lineSteps = is_array($line['steps'] ?? null) ? $line['steps'] : [];
        $line['steps'] = $lineSteps;
        $line['barCount'] = max(1, (int)($line['barCount'] ?? ceil(count($lineSteps) / $stepsPerBar)));
    }
    unset($line);
}
unset($section);
$data['sections'] = $sections;
$encoded = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
if ($encoded === false || strlen($encoded) > 900000) {
    api_json(422, ['error' => 'Session data is invalid or too large.']);
}

try {
    $pdo = api_db();
    $pdo->beginTransaction();
    $statement = $pdo->prepare('INSERT INTO songs (user_id, title, data) VALUES (?, ?, ?)');
    $statement->execute([$userId, $title, $encoded]);
    $songId = (int)$pdo->lastInsertId();
    if (is_array($sections) && count($sections) <= 32) {
        $sectionStatement = $pdo->prepare('INSERT INTO song_sections (song_id, name, position, rhythm_pattern, lyrics, rhyme_group) VALUES (?, ?, ?, ?, ?, ?)');
        foreach (array_values($sections) as $position => $section) {
            if (!is_array($section)) {
                continue;
            }
            $name = trim((string)($section['name'] ?? 'Section'));
            $lyrics = [];
            foreach (($section['lines'] ?? []) as $line) {
                if (!is_array($line)) {
                    continue;
                }
                $pickupSteps = is_array($line['pickupSteps'] ?? null) ? $line['pickupSteps'] : [];
                $lineSteps = is_array($line['steps'] ?? null) ? $line['steps'] : [];
                foreach (array_merge($pickupSteps, $lineSteps) as $step) {
                    if (is_array($step) && is_string($step['text'] ?? null) && trim($step['text']) !== '') {
                        $lyrics[] = trim($step['text']);
                    }
                }
            }
            $pattern = json_encode([
                'signature' => $data['signature'] ?? '4/4',
                'numerator' => $data['numerator'] ?? null,
                'denominator' => $data['denominator'] ?? null,
                'bpm' => $data['bpm'] ?? null,
                'swing' => $data['swing'] ?? null,
                'lines' => $section['lines'] ?? [],
            ], JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
            $sectionStatement->execute([
                $songId,
                substr($name === '' ? 'Section' : $name, 0, 80),
                $position,
                $pattern,
                implode(' ', $lyrics),
                isset($section['lines'][0]['rhymeTag']) ? substr((string)$section['lines'][0]['rhymeTag'], 0, 8) : null,
            ]);
        }
    }
    $pdo->commit();
    api_json(201, ['ok' => true, 'id' => $songId]);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    api_log_failure('save song', $error);
}
