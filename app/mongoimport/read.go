package mongoimport

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"app/course"
)

// The old API saved most documents without bson tags, so their keys are the lowercased Go field names.
type mongoUser struct {
	ID      string    `bson:"_id"`
	Email   string    `bson:"email"`
	Name    string    `bson:"name"`
	Role    string    `bson:"role"`
	Created time.Time `bson:"created"`
}

type mongoQuestion struct {
	ID      string `bson:"id"`
	Prompt  string `bson:"prompt"`
	Options []struct {
		Label    string `bson:"label"`
		Feedback string `bson:"feedback"`
	} `bson:"options"`
	Example string `bson:"example"`
}

func (q mongoQuestion) question() course.Question {
	out := course.Question{ID: q.ID, Prompt: q.Prompt, Example: q.Example, Options: []course.Option{}}
	for _, o := range q.Options {
		out.Options = append(out.Options, course.Option{Label: o.Label, Feedback: o.Feedback})
	}
	return out
}

type mongoRun struct {
	User     string `bson:"user"`
	Mission  string `bson:"mission"`
	Attempt  string `bson:"attempt"`
	Phase    string `bson:"phase"`
	Revision int    `bson:"revision"`
	Index    int    `bson:"index"`
	Score    int    `bson:"score"`
	Best     int    `bson:"best"`
	Info     struct {
		ID        string     `bson:"id"`
		Title     string     `bson:"title"`
		Track     string     `bson:"track"`
		Topic     string     `bson:"topic"`
		Mode      int        `bson:"mode"`
		Brief     string     `bson:"brief"`
		Readings  [][]string `bson:"readings"`
		CaseStudy bool       `bson:"casestudy"`
		Count     int        `bson:"count"`
	} `bson:"info"`
	Steps []struct {
		Question mongoQuestion `bson:"question"`
		Order    []int         `bson:"order"`
		Selected int           `bson:"selected"`
	} `bson:"steps"`
	Missed   map[string]bool `bson:"missed"`
	Updated  time.Time       `bson:"updated"`
	Imported bool            `bson:"imported"`
}

func (r mongoRun) run() Run {
	i := r.Info
	state := course.Run{
		Mission: r.Mission, Attempt: r.Attempt, Phase: r.Phase, Revision: r.Revision, Index: r.Index,
		Score: r.Score, Best: r.Best, Missed: r.Missed, Imported: r.Imported,
		Info: course.Summary{ID: i.ID, Title: i.Title, Track: i.Track, Topic: i.Topic, Mode: i.Mode, Brief: i.Brief,
			Readings: i.Readings, CaseStudy: i.CaseStudy, Count: i.Count},
	}
	for _, s := range r.Steps {
		state.Steps = append(state.Steps, course.Step{Question: s.Question.question(), Order: s.Order, Selected: s.Selected})
	}
	return Run{User: r.User, State: state, Updated: r.Updated}
}

type mongoTrack struct {
	ID          string         `bson:"_id"`
	Name        string         `bson:"name"`
	Description string         `bson:"description"`
	Accent      string         `bson:"accent"`
	Order       int            `bson:"order"`
	Topics      []course.Topic `bson:"topics"`
}

type mongoMission struct {
	ID        string          `bson:"_id"`
	Track     string          `bson:"track"`
	Topic     string          `bson:"topic"`
	Mode      int             `bson:"mode"`
	Title     string          `bson:"title"`
	Brief     string          `bson:"brief"`
	Readings  [][]string      `bson:"readings"`
	CaseStudy bool            `bson:"caseStudy"`
	Order     int             `bson:"order"`
	Questions []mongoQuestion `bson:"questions"`
}

type mongoMeta struct {
	Version string   `bson:"version"`
	Modes   []string `bson:"modes"`
}

type mongoUpload struct {
	At       time.Time          `bson:"at"`
	By       string             `bson:"by"`
	SHA256   string             `bson:"sha256"`
	Version  string             `bson:"version"`
	Tracks   course.ChangeCount `bson:"tracks"`
	Topics   course.ChangeCount `bson:"topics"`
	Missions course.ChangeCount `bson:"missions"`
}

// Read loads a Dump from the old API's database.
func Read(ctx context.Context, database *mongo.Database) (Dump, error) {
	var d Dump
	users, err := all[mongoUser](ctx, database, "users", nil)
	if err != nil {
		return d, err
	}
	for _, u := range users {
		d.Users = append(d.Users, User(u))
	}
	runs, err := all[mongoRun](ctx, database, "runs", nil)
	if err != nil {
		return d, err
	}
	for _, r := range runs {
		d.Runs = append(d.Runs, r.run())
	}

	var meta mongoMeta
	err = database.Collection("meta").FindOne(ctx, bson.M{"_id": "curriculum"}).Decode(&meta)
	if err != nil && !errors.Is(err, mongo.ErrNoDocuments) {
		return d, err
	}
	if err == nil {
		c := &Curriculum{Version: meta.Version, Modes: meta.Modes}
		tracks, err := all[mongoTrack](ctx, database, "tracks", bson.D{{Key: "order", Value: 1}})
		if err != nil {
			return d, err
		}
		for _, t := range tracks {
			c.Tracks = append(c.Tracks, course.Track{ID: t.ID, Name: t.Name, Description: t.Description, Accent: t.Accent, Order: t.Order, Topics: t.Topics})
		}
		missions, err := all[mongoMission](ctx, database, "missions", bson.D{{Key: "order", Value: 1}})
		if err != nil {
			return d, err
		}
		for _, m := range missions {
			doc := course.MissionDoc{ID: m.ID, Track: m.Track, Topic: m.Topic, Mode: m.Mode, Title: m.Title, Brief: m.Brief,
				Readings: m.Readings, CaseStudy: m.CaseStudy, Order: m.Order}
			for _, q := range m.Questions {
				doc.Questions = append(doc.Questions, q.question())
			}
			c.Missions = append(c.Missions, doc)
		}
		d.Curriculum = c
	}

	uploads, err := all[mongoUpload](ctx, database, "curriculum_uploads", bson.D{{Key: "at", Value: 1}})
	if err != nil {
		return d, err
	}
	for _, u := range uploads {
		d.Uploads = append(d.Uploads, Upload{At: u.At, By: u.By, SHA256: u.SHA256, Version: u.Version,
			Changes: map[string]course.ChangeCount{"tracks": u.Tracks, "topics": u.Topics, "missions": u.Missions}})
	}
	return d, nil
}

func all[T any](ctx context.Context, database *mongo.Database, collection string, sort bson.D) ([]T, error) {
	opts := options.Find()
	if sort != nil {
		opts.SetSort(sort)
	}
	cur, err := database.Collection(collection).Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	var out []T
	return out, cur.All(ctx, &out)
}
