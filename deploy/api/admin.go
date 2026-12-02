package main

import (
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// stats is the administrator overview: who is learning and how far they have got.
func (a *app) stats(w http.ResponseWriter, r *http.Request, _ string) {
	ctx := r.Context()
	users, err := a.db.Collection("users").CountDocuments(ctx, bson.M{})
	if err != nil {
		problem(w, err)
		return
	}
	cur, err := a.db.Collection("runs").Aggregate(ctx, bson.A{
		bson.M{"$match": bson.M{"best": bson.M{"$gte": 0}}},
		bson.M{"$group": bson.M{"_id": "$mission", "completed": bson.M{"$sum": 1}, "average": bson.M{"$avg": "$best"}}},
		bson.M{"$sort": bson.M{"_id": 1}},
	})
	if err != nil {
		problem(w, err)
		return
	}
	var grouped []struct {
		ID        string  `bson:"_id"`
		Completed int     `bson:"completed"`
		Average   float64 `bson:"average"`
	}
	if err := cur.All(ctx, &grouped); err != nil {
		problem(w, err)
		return
	}
	missions := make([]map[string]any, 0, len(grouped))
	for _, g := range grouped {
		title := g.ID
		if m, ok := a.course().Missions[g.ID]; ok {
			title = m.Title
		}
		missions = append(missions, map[string]any{"id": g.ID, "title": title, "completed": g.Completed, "average": g.Average})
	}
	recent, err := a.recentActivity(r)
	if err != nil {
		problem(w, err)
		return
	}
	respond(w, map[string]any{"users": users, "totalMissions": len(a.course().Missions), "missions": missions, "recent": recent})
}

func (a *app) recentActivity(r *http.Request) ([]map[string]any, error) {
	ctx := r.Context()
	cur, err := a.db.Collection("runs").Find(ctx, bson.M{}, options.Find().SetSort(bson.D{{Key: "updated", Value: -1}}).SetLimit(20).
		SetProjection(bson.M{"user": 1, "mission": 1, "phase": 1, "best": 1, "updated": 1}))
	if err != nil {
		return nil, err
	}
	var runs []run
	if err := cur.All(ctx, &runs); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(runs))
	for _, s := range runs {
		ids = append(ids, s.User)
	}
	emails := map[string]string{}
	if len(ids) > 0 {
		uc, err := a.db.Collection("users").Find(ctx, bson.M{"_id": bson.M{"$in": ids}})
		if err != nil {
			return nil, err
		}
		var found []struct {
			ID    string `bson:"_id"`
			Email string
		}
		if err := uc.All(ctx, &found); err != nil {
			return nil, err
		}
		for _, u := range found {
			emails[u.ID] = u.Email
		}
	}
	out := make([]map[string]any, 0, len(runs))
	for _, s := range runs {
		out = append(out, map[string]any{"email": emails[s.User], "mission": s.Mission, "phase": s.Phase, "best": s.Best, "updated": s.Updated.Format(time.RFC3339)})
	}
	return out, nil
}

const usersPageSize = 50

type trackProgress struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Completed int    `json:"completed"`
	Total     int    `json:"total"`
}

// progressByTrack folds a learner's runs into completed/total per track of the current curriculum.
func progressByTrack(c *course, runs []run) []trackProgress {
	totals := map[string]int{}
	for _, m := range c.List {
		totals[m.Track]++
	}
	done := map[string]int{}
	for _, s := range runs {
		if m, ok := c.Missions[s.Mission]; ok && s.Best >= 0 {
			done[m.Track]++
		}
	}
	out := make([]trackProgress, 0, len(c.Tracks))
	for _, t := range c.Tracks {
		out = append(out, trackProgress{ID: t.ID, Name: t.Name, Completed: done[t.ID], Total: totals[t.ID]})
	}
	return out
}

type adminUser struct {
	ID      string    `bson:"_id"`
	Email   string    `bson:"email"`
	Name    string    `bson:"name"`
	Role    string    `bson:"role"`
	Created time.Time `bson:"created"`
}

func (u adminUser) view() map[string]any {
	out := map[string]any{"id": u.ID, "email": u.Email, "name": u.Name, "role": u.Role}
	if !u.Created.IsZero() {
		out["created"] = u.Created.Format(time.RFC3339)
	}
	return out
}

func lastPlayed(runs []run) time.Time {
	var last time.Time
	for _, s := range runs {
		if s.Updated.After(last) {
			last = s.Updated
		}
	}
	return last
}

// adminUsers lists learners (searchable, paged) with their progress per track.
func (a *app) adminUsers(w http.ResponseWriter, r *http.Request, _ string) {
	ctx := r.Context()
	filter := bson.M{}
	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		re := bson.Regex{Pattern: regexp.QuoteMeta(q), Options: "i"}
		filter = bson.M{"$or": bson.A{bson.M{"email": re}, bson.M{"name": re}}}
	}
	skip, _ := strconv.Atoi(r.URL.Query().Get("skip"))
	skip = min(max(skip, 0), 100000)
	total, err := a.db.Collection("users").CountDocuments(ctx, filter)
	if err != nil {
		problem(w, err)
		return
	}
	cur, err := a.db.Collection("users").Find(ctx, filter, options.Find().SetSort(bson.D{{Key: "email", Value: 1}}).SetSkip(int64(skip)).SetLimit(usersPageSize))
	if err != nil {
		problem(w, err)
		return
	}
	var users []adminUser
	if err := cur.All(ctx, &users); err != nil {
		problem(w, err)
		return
	}
	ids := make([]string, len(users))
	for i, u := range users {
		ids[i] = u.ID
	}
	byUser := map[string][]run{}
	if len(ids) > 0 {
		rc, err := a.db.Collection("runs").Find(ctx, bson.M{"user": bson.M{"$in": ids}}, options.Find().SetProjection(bson.M{"user": 1, "mission": 1, "best": 1, "phase": 1, "updated": 1}))
		if err != nil {
			problem(w, err)
			return
		}
		var runs []run
		if err := rc.All(ctx, &runs); err != nil {
			problem(w, err)
			return
		}
		for _, s := range runs {
			byUser[s.User] = append(byUser[s.User], s)
		}
	}
	c := a.course()
	rows := make([]map[string]any, 0, len(users))
	for _, u := range users {
		runs := byUser[u.ID]
		row := u.view()
		row["started"] = len(runs)
		row["tracks"] = progressByTrack(c, runs)
		if last := lastPlayed(runs); !last.IsZero() {
			row["lastActive"] = last.Format(time.RFC3339)
		}
		rows = append(rows, row)
	}
	respond(w, map[string]any{"total": total, "pageSize": usersPageSize, "users": rows})
}

// adminUser returns one learner with every mission they have touched and the questions they missed.
func (a *app) adminUser(w http.ResponseWriter, r *http.Request, _ string) {
	ctx := r.Context()
	var u adminUser
	err := a.db.Collection("users").FindOne(ctx, bson.M{"_id": r.PathValue("id")}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		problem(w, err)
		return
	}
	rc, err := a.db.Collection("runs").Find(ctx, bson.M{"user": u.ID}, options.Find().SetSort(bson.D{{Key: "updated", Value: -1}}))
	if err != nil {
		problem(w, err)
		return
	}
	var runs []run
	if err := rc.All(ctx, &runs); err != nil {
		problem(w, err)
		return
	}
	c := a.course()
	rows := make([]map[string]any, 0, len(runs))
	for _, s := range runs {
		title, trackID, count := s.Mission, "", len(s.Steps)
		if m, ok := c.Missions[s.Mission]; ok {
			title, trackID = m.Title, m.Track
		} else {
			title, trackID = s.Info.Title, s.Info.Track
		}
		missed := []map[string]string{}
		for _, st := range s.Steps {
			if s.Missed[st.Question.ID] {
				missed = append(missed, map[string]string{"id": st.Question.ID, "prompt": st.Question.Prompt})
			}
		}
		rows = append(rows, map[string]any{"mission": s.Mission, "title": title, "track": trackID, "best": s.Best, "count": count,
			"phase": s.Phase, "imported": s.Imported, "updated": s.Updated.Format(time.RFC3339), "missed": missed})
	}
	slices.SortStableFunc(rows, func(x, y map[string]any) int { return strings.Compare(y["updated"].(string), x["updated"].(string)) })
	out := u.view()
	out["tracks"] = progressByTrack(c, runs)
	out["runs"] = rows
	if last := lastPlayed(runs); !last.IsZero() {
		out["lastActive"] = last.Format(time.RFC3339)
	}
	respond(w, out)
}
