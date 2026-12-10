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

// State is the run as the course package works on it.
func (r Run) State() course.Run {
	return course.Run{Mission: r.MissionID, Attempt: r.Attempt, Phase: r.Phase, Revision: r.Revision, Index: r.Index,
		Score: r.Score, Best: r.Best, Info: r.Info.V, Steps: r.Steps.V, Missed: r.Missed.V, Imported: r.Imported}
}

// SetState copies a run's progress back onto the stored row, keeping its owner and timestamps.
func (r *Run) SetState(s course.Run) {
	if s.Missed == nil {
		s.Missed = map[string]bool{}
	}
	if s.Steps == nil {
		s.Steps = []course.Step{}
	}
	r.MissionID, r.Attempt, r.Phase, r.Revision, r.Index = s.Mission, s.Attempt, s.Phase, s.Revision, s.Index
	r.Score, r.Best, r.Imported = s.Score, s.Best, s.Imported
	r.Info = db.JSON[course.Summary]{V: s.Info}
	r.Steps = db.JSON[[]course.Step]{V: s.Steps}
	r.Missed = db.JSON[map[string]bool]{V: s.Missed}
}
