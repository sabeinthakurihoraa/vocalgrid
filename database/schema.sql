CREATE DATABASE IF NOT EXISTS vocalgrid
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE vocalgrid;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS songs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  data JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_songs_user_updated (user_id, updated_at),
  CONSTRAINT fk_songs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS song_sections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  song_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  rhythm_pattern JSON NOT NULL,
  lyrics TEXT NOT NULL,
  rhyme_group VARCHAR(8) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_song_sections_order (song_id, position),
  CONSTRAINT fk_song_sections_song FOREIGN KEY (song_id) REFERENCES songs (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rhythm_presets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  name VARCHAR(100) NOT NULL,
  pattern JSON NOT NULL,
  is_builtin TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_presets_user (user_id, name),
  CONSTRAINT fk_presets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO rhythm_presets (user_id, name, pattern, is_builtin)
SELECT NULL, 'Syncopated pop · 4/4',
  JSON_OBJECT('signature', '4/4', 'resolution', 16, 'hits', JSON_ARRAY(0, 3, 4, 7, 10, 12, 15), 'pitches', JSON_ARRAY(1, 2, 1, 2, 1, 0, 1)), 1
WHERE NOT EXISTS (SELECT 1 FROM rhythm_presets WHERE name = 'Syncopated pop · 4/4' AND is_builtin = 1);
INSERT INTO rhythm_presets (user_id, name, pattern, is_builtin)
SELECT NULL, 'Waltz ballad · 3/4',
  JSON_OBJECT('signature', '3/4', 'resolution', 6, 'hits', JSON_ARRAY(0, 2, 3, 5), 'pitches', JSON_ARRAY(1, 0, 1, 2)), 1
WHERE NOT EXISTS (SELECT 1 FROM rhythm_presets WHERE name = 'Waltz ballad · 3/4' AND is_builtin = 1);
INSERT INTO rhythm_presets (user_id, name, pattern, is_builtin)
SELECT NULL, 'Sway · 6/8',
  JSON_OBJECT('signature', '6/8', 'resolution', 12, 'hits', JSON_ARRAY(0, 3, 4, 6, 9, 10), 'pitches', JSON_ARRAY(1, 1, 2, 0, 1, 2)), 1
WHERE NOT EXISTS (SELECT 1 FROM rhythm_presets WHERE name = 'Sway · 6/8' AND is_builtin = 1);
INSERT INTO rhythm_presets (user_id, name, pattern, is_builtin)
SELECT NULL, 'Double-time cadence · 4/4',
  JSON_OBJECT('signature', '4/4', 'resolution', 16, 'hits', JSON_ARRAY(0, 2, 4, 6, 8, 10, 12, 14), 'pitches', JSON_ARRAY(0, 1, 0, 2, 1, 2, 1, 0)), 1
WHERE NOT EXISTS (SELECT 1 FROM rhythm_presets WHERE name = 'Double-time cadence · 4/4' AND is_builtin = 1);
