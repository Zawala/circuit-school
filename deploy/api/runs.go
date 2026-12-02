package main

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"net/http"
	"slices"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type step struct {
	Question question
	Order    []int
	Selected int
}
type run struct {
	User, Mission, Attempt, Phase string
	Revision, Index, Score, Best  int
	Info                          summary
	Steps                         []step
	Missed                        map[string]bool
	Updated                       time.Time
	// Imported marks a run created from a browser save; it is not a session to resume until played.
	Imported bool
}

func newRun(owner string, m mission) run {
	s := run{User: owner, Mission: m.ID, Attempt: randomToken(), Phase: "brief", Info: m.summary, Best: -1, Updated: time.Now(), Missed: map[string]bool{}}
	for _, q := range m.Questions {
		s.Steps = append(s.Steps, step{Question: q, Order: rand.Perm(len(q.Options)), Selected: -1})
	}
	return s
}
func (s step) view(selected int) map[string]any {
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

func (s run) view() map[string]any {
	out := map[string]any{"mission": s.Info, "attempt": s.Attempt, "revision": s.Revision, "index": s.Index, "phase": s.Phase, "score": s.Score, "best": s.Best}
	if (s.Phase == "question" || s.Phase == "feedback") && s.Index < len(s.Steps) {
		current := s.Steps[s.Index]
		out["question"] = current.view(current.Selected)
	}
	return out
}
func ownerMission(r *http.Request, user string) bson.M {
	return bson.M{"user": user, "mission": r.PathValue("mission")}
}

func (a *app) open(w http.ResponseWriter, r *http.Request, user string) {
	filter := ownerMission(r, user)
	var s run
	col := a.db.Collection("runs")
	err := col.FindOne(r.Context(), filter).Decode(&s)
	if errors.Is(err, mongo.ErrNoDocuments) {
		m, ok := a.course().Missions[r.PathValue("mission")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		s = newRun(user, m)
		_, err = col.InsertOne(r.Context(), s)
		if mongo.IsDuplicateKeyError(err) {
			err = col.FindOne(r.Context(), filter).Decode(&s)
		}
	}
	if err != nil {
		problem(w, err)
		return
	}
	respond(w, s.view())
}

type command struct {
	Kind, Attempt, Question string
	Revision                int
	Choice                  *int
}

func (s *run) apply(c command, m mission) (map[string]any, error) {
	invalid := errors.New("Action does not match this mission step")
	if len(s.Steps) == 0 || s.Index < 0 || s.Index >= len(s.Steps) {
		return nil, invalid
	}
	step := &s.Steps[s.Index]
	switch c.Kind {
	case "next":
		switch s.Phase {
		case "brief":
			s.Phase = "question"
		case "feedback":
			if s.Index+1 == len(s.Steps) {
				s.Phase = "result"
			} else {
				s.Index++
				s.Phase = "question"
			}
		default:
			return nil, invalid
		}
	case "answer":
		if s.Phase != "question" || c.Question != step.Question.ID || !validChoice(c.Choice, *step) {
			return nil, invalid
		}
		step.Selected = *c.Choice
		s.Phase = "feedback"
		if step.Order[*c.Choice] == 0 {
			s.Score++
			delete(s.Missed, c.Question)
		} else {
			s.Missed[c.Question] = true
		}
		if s.Index == len(s.Steps)-1 {
			s.Best = max(s.Best, s.Score)
		}
	case "replay":
		if s.Phase != "result" || m.ID == "" {
			return nil, invalid
		}
		next := newRun(s.User, m)
		next.Best = s.Best
		next.Revision = s.Revision
		for _, q := range m.Questions {
			if s.Missed[q.ID] {
				next.Missed[q.ID] = true
			}
		}
		*s = next
	case "review", "checkReview":
		if !s.Missed[c.Question] {
			return nil, invalid
		}
		for _, item := range s.Steps {
			if item.Question.ID != c.Question {
				continue
			}
			selected := -1
			if c.Kind == "checkReview" {
				if !validChoice(c.Choice, item) {
					return nil, invalid
				}
				selected = *c.Choice
				if item.Order[selected] == 0 {
					delete(s.Missed, c.Question)
				}
			}
			return item.view(selected), nil
		}
		return nil, invalid
	default:
		return nil, invalid
	}
	return nil, nil
}
func validChoice(choice *int, s step) bool {
	return choice != nil && *choice >= 0 && *choice < len(s.Order)
}

func (a *app) action(w http.ResponseWriter, r *http.Request, user string) {
	var cmd command
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&cmd); err != nil {
		http.Error(w, "Invalid action", 400)
		return
	}
	filter := ownerMission(r, user)
	col := a.db.Collection("runs")
	var s run
	err := col.FindOne(r.Context(), filter).Decode(&s)
	if errors.Is(err, mongo.ErrNoDocuments) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		problem(w, err)
		return
	}
	if cmd.Attempt != s.Attempt || cmd.Revision != s.Revision {
		respond(w, s.view())
		return
	}
	review, err := s.apply(cmd, a.course().Missions[s.Mission])
	if err != nil {
		http.Error(w, err.Error(), 409)
		return
	}
	if cmd.Kind != "review" {
		filter["attempt"] = cmd.Attempt
		filter["revision"] = cmd.Revision
		s.Revision++
		s.Imported = false
		s.Updated = time.Now()
		result, err := col.ReplaceOne(r.Context(), filter, s)
		if err != nil {
			problem(w, err)
			return
		}
		if result.MatchedCount == 0 {
			if err = col.FindOne(r.Context(), ownerMission(r, user)).Decode(&s); err != nil {
				problem(w, err)
				return
			}
			review = nil
		}
	}
	out := s.view()
	if review != nil {
		out["review"] = review
	}
	respond(w, out)
}

func (a *app) progress(w http.ResponseWriter, r *http.Request, user string) {
	cur, err := a.db.Collection("runs").Find(r.Context(), bson.M{"user": user}, options.Find().SetProjection(bson.M{"mission": 1, "best": 1, "phase": 1, "updated": 1, "missed": 1, "imported": 1, "steps.question.id": 1, "steps.question.prompt": 1}).SetSort(bson.D{{Key: "updated", Value: -1}}))
	if err != nil {
		problem(w, err)
		return
	}
	defer cur.Close(r.Context())
	rows := []map[string]any{}
	for cur.Next(r.Context()) {
		var s run
		if err := cur.Decode(&s); err != nil {
			problem(w, err)
			return
		}
		missed := map[string]string{}
		for _, step := range s.Steps {
			if s.Missed[step.Question.ID] {
				missed[step.Question.ID] = step.Question.Prompt
			}
		}
		rows = append(rows, map[string]any{"mission": s.Mission, "best": s.Best, "phase": s.Phase, "missed": missed, "imported": s.Imported})
	}
	if err := cur.Err(); err != nil {
		problem(w, err)
		return
	}
	respond(w, rows)
}
