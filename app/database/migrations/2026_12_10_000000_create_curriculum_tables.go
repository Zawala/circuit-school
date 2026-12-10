package migrations

import (
	"context"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

func createCurriculumTables(ctx context.Context) error {
	err := schema.Create(ctx, "tracks", func(table *schema.Blueprint) {
		table.String("id").Primary()
		table.String("name")
		table.Text("description")
		table.String("accent").Default("")
		table.Integer("position").Default(0)
		table.JSONB("topics").Default("[]")
		table.Timestamps()
	})
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "missions", func(table *schema.Blueprint) {
		table.String("id").Primary()
		table.String("track_id")
		table.String("topic")
		table.Integer("mode")
		table.String("title")
		table.Text("brief")
		table.JSONB("readings").Default("[]")
		table.Boolean("case_study").Default(false)
		table.Integer("position").Default(0)
		table.JSONB("questions")
		table.Timestamps()

		table.Foreign("track_id").References("tracks").CascadeOnDelete()
		table.Index("track_id", "mode")
	})
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "curriculum_meta", func(table *schema.Blueprint) {
		table.ID()
		table.String("version")
		table.JSONB("modes").Default("[]")
		table.Timestamps()
	})
	if err != nil {
		return err
	}

	now := time.Now().UTC()
	// The one metadata row exists from the start, with an empty version until the curriculum is seeded,
	// so every curriculum write can lock it, even the first.
	err = db.Table("curriculum_meta").Insert(ctx, db.Values{"version": "", "created_at": now, "updated_at": now})
	if err != nil {
		return err
	}

	return schema.Create(ctx, "curriculum_uploads", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Nullable().Constrained().NullOnDelete()
		table.String("by_email")
		table.String("sha256").Length(64)
		table.String("version")
		table.JSONB("changes").Default("{}")
		table.Timestamps()

		table.Index("created_at")
	})
}
