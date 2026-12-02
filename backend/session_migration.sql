USE hockey_training_assistant;
CREATE TABLE IF NOT EXISTS guest_tokens (
 player_id BIGINT UNSIGNED PRIMARY KEY,
 token_hash CHAR(64) NOT NULL UNIQUE,
 FOREIGN KEY (player_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS training_sessions (
 session_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 workout_id BIGINT UNSIGNED NOT NULL,
 player_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(150) NOT NULL,
 planned_count INT UNSIGNED NOT NULL,
 completed_count INT UNSIGNED NOT NULL DEFAULT 0,
 partial BOOLEAN NOT NULL DEFAULT FALSE,
 ended_early BOOLEAN NOT NULL DEFAULT FALSE,
 status VARCHAR(30) NOT NULL,
 started_at DATETIME(6) NOT NULL,
 active_since DATETIME(6),
 completed_at DATETIME(6),
 active_us BIGINT UNSIGNED NOT NULL DEFAULT 0,
 INDEX history_idx (player_id,completed_at),
 FOREIGN KEY (workout_id) REFERENCES workouts(workout_id),
 FOREIGN KEY (player_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS session_steps (
 session_id BIGINT UNSIGNED NOT NULL,
 sequence_number INT UNSIGNED NOT NULL,
 drill_id BIGINT UNSIGNED NOT NULL,
 target_seconds INT UNSIGNED,
 PRIMARY KEY (session_id,sequence_number),
 FOREIGN KEY (session_id) REFERENCES training_sessions(session_id),
 FOREIGN KEY (drill_id) REFERENCES drills(drill_id)
) ENGINE=InnoDB;
