package models

import (
	"time"

	"go.laravel.com/db"

	"app/course"
)

type Track struct {
	ID          string                  `json:"id"`
	Name        string                  `json:"name"`
	Description string                  `json:"description"`
	Accent      string                  `json:"accent" db:",default"`
	Position    int                     `json:"-" db:",default"`
	Topics      db.JSON[[]course.Topic] `json:"topics"`
	CreatedAt   time.Time               `json:"-"`
	UpdatedAt   time.Time               `json:"-"`
}

type Mission struct {
	ID        string                     `json:"id"`
	TrackID   string                     `json:"track"`
	Topic     string                     `json:"topic"`
	Mode      int                        `json:"mode"`
	Title     string                     `json:"title"`
	Brief     string                     `json:"brief"`
	Readings  db.JSON[[][]string]        `json:"readings"`
	CaseStudy bool                       `json:"caseStudy"`
	Position  int                        `json:"-" db:",default"`
	Questions db.JSON[[]course.Question] `json:"questions"`
	CreatedAt time.Time                  `json:"-"`
	UpdatedAt time.Time                  `json:"-"`
}

// CurriculumMeta is a single row: the current curriculum version, which every instance polls to know when to reload.
type CurriculumMeta struct {
	ID        int64             `json:"id"`
	Version   string            `json:"version"`
	Modes     db.JSON[[]string] `json:"modes"`
	CreatedAt time.Time         `json:"created_at"`
	UpdatedAt time.Time         `json:"updated_at"`
}

func (CurriculumMeta) TableName() string { return "curriculum_meta" }

type CurriculumUpload struct {
	ID        int64                                  `json:"id"`
	UserID    *int64                                 `json:"user_id"`
	ByEmail   string                                 `json:"by"`
	SHA256    string                                 `json:"sha256" db:"sha256"`
	Version   string                                 `json:"version"`
	Changes   db.JSON[map[string]course.ChangeCount] `json:"changes"`
	CreatedAt time.Time                              `json:"at"`
	UpdatedAt time.Time                              `json:"-"`
}
