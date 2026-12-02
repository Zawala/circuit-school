package main

import (
	"net/http"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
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
		if m, ok := a.missions[g.ID]; ok {
			title = m.Title
		}
		missions = append(missions, map[string]any{"id": g.ID, "title": title, "completed": g.Completed, "average": g.Average})
	}
	recent, err := a.recentActivity(r)
	if err != nil {
		problem(w, err)
		return
	}
	respond(w, map[string]any{"users": users, "totalMissions": len(a.missions), "missions": missions, "recent": recent})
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
