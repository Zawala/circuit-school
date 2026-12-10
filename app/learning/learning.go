// Package learning stores learners' runs: opening a mission, acting on it, reading progress, and
// importing a save from the standalone edition. Grading itself lives in package course.
package learning

import (
	"context"
	"errors"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/course"
	"app/models"
)

var (
	// ErrUnknownMission is a mission that is neither in the curriculum nor already started.
	ErrUnknownMission = errors.New("no such mission")
	// ErrMoved is an action sent from a page that is behind the stored run, such as a second tab.
	ErrMoved = errors.New("this mission moved on in another tab or window, so the latest step is shown")
	// ErrHasProgress refuses a browser-save import into an account that already has runs.
	ErrHasProgress = errors.New("this account already has progress, so the browser save was not imported")
)

func runOf(userID int64, missionID string) *model.Builder[models.Run] {
	return model.Query[models.Run]().WhereEq("user_id", userID).WhereEq("mission_id", missionID)
}

// Open returns the learner's run for a mission, starting one if needed. A run whose mission was since
// removed from the curriculum is still returned, since it carries its own snapshot.
func Open(ctx context.Context, userID int64, c *course.Course, missionID string) (models.Run, error) {
	row, err := runOf(userID, missionID).First(ctx)
	if !db.IsNotFound(err) {
		return row, err
	}
	m, ok := c.Missions[missionID]
	if !ok {
		return row, ErrUnknownMission
	}
	row = models.Run{UserID: userID}
	row.SetState(course.NewRun(m))
	// The savepoint keeps a lost race (two tabs opening the same mission) from aborting an outer transaction.
	err = db.Transaction(ctx, func(ctx context.Context) error { return model.Create(ctx, &row) })
	if db.IsUniqueViolation(err) {
		return runOf(userID, missionID).First(ctx)
	}
	return row, err
}

// Act applies one learner command under a row lock. It returns the run after the command and, for the
// review commands, the reviewed question. A command whose attempt or revision is not the stored one
// returns ErrMoved and changes nothing; one that doesn't fit the current step returns
// course.ErrInvalidAction.
func Act(ctx context.Context, userID int64, c *course.Course, missionID string, cmd course.Command) (course.Run, map[string]any, error) {
	var state course.Run
	var review map[string]any
	err := db.Transaction(ctx, func(ctx context.Context) error {
		row, err := runOf(userID, missionID).LockForUpdate().First(ctx)
		if err != nil {
			return err
		}
		state = row.State()
		if cmd.Attempt != state.Attempt || cmd.Revision != state.Revision {
			return ErrMoved
		}
		next := state
		next.Missed = clone(state.Missed)
		next.Steps = append([]course.Step(nil), state.Steps...)
		if review, err = next.Apply(cmd, c.Missions[state.Mission]); err != nil {
			return err
		}
		if cmd.Kind == "review" {
			return nil
		}
		next.Revision++
		next.Imported = false
		row.SetState(next)
		if err := model.Save(ctx, &row); err != nil {
			return err
		}
		state = next
		return nil
	})
	return state, review, err
}

func clone(m map[string]bool) map[string]bool {
	out := make(map[string]bool, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

// Progress is one run as the mission library and progress pages show it. Missed maps question ids to prompts.
type Progress struct {
	Mission  string            `json:"mission"`
	Best     int               `json:"best"`
	Phase    string            `json:"phase"`
	Missed   map[string]string `json:"missed"`
	Imported bool              `json:"imported"`
}

// ProgressOf lists the learner's runs, most recently played first.
func ProgressOf(ctx context.Context, userID int64) ([]Progress, error) {
	rows, err := model.Query[models.Run]().WhereEq("user_id", userID).Latest("updated_at").Get(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Progress, 0, len(rows))
	for _, row := range rows {
		missed := map[string]string{}
		for _, step := range row.Steps.V {
			if row.Missed.V[step.Question.ID] {
				missed[step.Question.ID] = step.Question.Prompt
			}
		}
		out = append(out, Progress{Mission: row.MissionID, Best: row.Best, Phase: row.Phase, Missed: missed, Imported: row.Imported})
	}
	return out, nil
}

// Import turns a standalone-edition browser save into runs, once, for an account with no progress yet.
func Import(ctx context.Context, userID int64, c *course.Course, save course.LegacySave) (int, error) {
	runs := course.RunsFromLegacy(save, c.Missions)
	err := db.Transaction(ctx, func(ctx context.Context) error {
		// Lock the learner's row so two concurrent imports can't both see an empty account.
		if _, err := model.Query[models.User]().WhereEq("id", userID).LockForUpdate().First(ctx); err != nil {
			return err
		}
		exists, err := model.Query[models.Run]().WhereEq("user_id", userID).Exists(ctx)
		if err != nil {
			return err
		}
		if exists {
			return ErrHasProgress
		}
		for _, r := range runs {
			row := models.Run{UserID: userID}
			row.SetState(r)
			if err := model.Create(ctx, &row); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(runs), nil
}
