package course

import (
	cryptorand "crypto/rand"
	"errors"
	"math/rand/v2"
	"slices"
)

const (
	PhaseBrief    = "brief"
	PhaseQuestion = "question"
	PhaseFeedback = "feedback"
	PhaseResult   = "result"
)

var ErrInvalidAction = errors.New("Action does not match this mission step")

// Run is a learner's progress through one mission. Steps hold the questions with their answers,
// so a Run must only ever reach the browser through View.
type Run struct {
	Mission  string
	Attempt  string
	Phase    string
	Revision int
	Index    int
	Score    int
	Best     int
	Info     Summary
	Steps    []Step
	Missed   map[string]bool
	// Imported marks a run created from a browser save: it is not a session to resume until played.
	Imported bool
}

// Command is one learner action. Attempt and Revision must match the stored run, so a stale tab cannot
// answer a question twice or act on an attempt that was replayed elsewhere.
type Command struct {
	Kind     string `json:"kind"`
	Attempt  string `json:"attempt"`
	Question string `json:"question"`
	Revision int    `json:"revision"`
	Choice   *int   `json:"choice"`
}

func NewRun(m Mission) Run {
	r := Run{Mission: m.ID, Attempt: token(), Phase: PhaseBrief, Info: m.Summary, Best: -1, Missed: map[string]bool{}, Steps: []Step{}}
	for _, q := range m.Questions {
		r.Steps = append(r.Steps, Step{Question: q, Order: rand.Perm(len(q.Options)), Selected: -1})
	}
	return r
}

// View shows a question in its shuffled order. The correct answer, feedback and example are only
// included once a choice has been made (selected >= 0).
func (s Step) View(selected int) map[string]any {
	q := s.Question
	labels := make([]string, len(s.Order))
	for i, idx := range s.Order {
		labels[i] = q.Options[idx].Label
	}
	out := map[string]any{"id": q.ID, "prompt": q.Prompt, "choices": labels}
	if selected >= 0 {
		feedback := make([]string, len(s.Order))
		for i, idx := range s.Order {
			feedback[i] = q.Options[idx].Feedback
		}
		out["feedback"] = feedback
		out["selected"] = selected
		out["correct"] = slices.Index(s.Order, 0)
		out["example"] = q.Example
	}
	return out
}

func (r Run) View() map[string]any {
	out := map[string]any{"mission": r.Info, "attempt": r.Attempt, "revision": r.Revision, "index": r.Index, "phase": r.Phase, "score": r.Score, "best": r.Best}
	if (r.Phase == PhaseQuestion || r.Phase == PhaseFeedback) && r.Index < len(r.Steps) {
		current := r.Steps[r.Index]
		out["question"] = current.View(current.Selected)
	}
	return out
}

// Apply runs one command against the run. Review commands return the reviewed question's view and,
// for "review", leave the run unchanged; the caller saves the run for every other kind.
func (r *Run) Apply(c Command, m Mission) (map[string]any, error) {
	if len(r.Steps) == 0 || r.Index < 0 || r.Index >= len(r.Steps) {
		return nil, ErrInvalidAction
	}
	step := &r.Steps[r.Index]
	switch c.Kind {
	case "next":
		switch r.Phase {
		case PhaseBrief:
			r.Phase = PhaseQuestion
		case PhaseFeedback:
			if r.Index+1 == len(r.Steps) {
				r.Phase = PhaseResult
			} else {
				r.Index++
				r.Phase = PhaseQuestion
			}
		default:
			return nil, ErrInvalidAction
		}
	case "answer":
		if r.Phase != PhaseQuestion || c.Question != step.Question.ID || !validChoice(c.Choice, *step) {
			return nil, ErrInvalidAction
		}
		step.Selected = *c.Choice
		r.Phase = PhaseFeedback
		if step.Order[*c.Choice] == 0 {
			r.Score++
			delete(r.Missed, c.Question)
		} else {
			r.Missed[c.Question] = true
		}
		if r.Index == len(r.Steps)-1 {
			r.Best = max(r.Best, r.Score)
		}
	case "replay":
		if r.Phase != PhaseResult || m.ID == "" {
			return nil, ErrInvalidAction
		}
		next := NewRun(m)
		next.Best = r.Best
		next.Revision = r.Revision
		for _, q := range m.Questions {
			if r.Missed[q.ID] {
				next.Missed[q.ID] = true
			}
		}
		*r = next
	case "review", "checkReview":
		if !r.Missed[c.Question] {
			return nil, ErrInvalidAction
		}
		for _, item := range r.Steps {
			if item.Question.ID != c.Question {
				continue
			}
			selected := -1
			if c.Kind == "checkReview" {
				if !validChoice(c.Choice, item) {
					return nil, ErrInvalidAction
				}
				selected = *c.Choice
				if item.Order[selected] == 0 {
					delete(r.Missed, c.Question)
				}
			}
			return item.View(selected), nil
		}
		return nil, ErrInvalidAction
	default:
		return nil, ErrInvalidAction
	}
	return nil, nil
}

func validChoice(choice *int, s Step) bool {
	return choice != nil && *choice >= 0 && *choice < len(s.Order)
}

func token() string {
	return cryptorand.Text()
}
