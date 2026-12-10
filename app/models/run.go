package models

import (
	"time"

	"go.laravel.com/db"

	"app/course"
)

// Run is one learner's attempt at a mission. It snapshots the mission (Info) and its questions (Steps),
// and Revision guards against two tabs answering the same step.
type Run struct {
	ID        int64                    `json:"id"`
	UserID    int64                    `json:"user_id"`
	MissionID string                   `json:"mission"`
	Attempt   string                   `json:"attempt"`
	Phase     string                   `json:"phase"`
	Revision  int                      `json:"revision" db:",default"`
	Index     int                      `json:"index" db:"step_index,default"`
	Score     int                      `json:"score" db:",default"`
	Best      int                      `json:"best" db:",default"`
	Info      db.JSON[course.Summary]  `json:"info"`
	Steps     db.JSON[[]course.Step]   `json:"-"`
	Missed    db.JSON[map[string]bool] `json:"missed"`
	Imported  bool                     `json:"imported" db:",default"`
	CreatedAt time.Time                `json:"created_at"`
	UpdatedAt time.Time                `json:"updated_at"`
}
