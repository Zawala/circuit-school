package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// Runs keep a snapshot of the mission and its questions, so mission_id has no foreign key:
// a run stays playable and reviewable if the curriculum later changes or drops the mission.
func createRunsTable(ctx context.Context) error {
	return schema.Create(ctx, "runs", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("mission_id")
		table.String("attempt")
		table.String("phase")
		table.Integer("revision").Default(0)
		table.Integer("step_index").Default(0)
		table.Integer("score").Default(0)
		table.Integer("best").Default(-1)
		table.JSONB("info")
		table.JSONB("steps")
		table.JSONB("missed").Default("{}")
		table.Boolean("imported").Default(false)
		table.Timestamps()

		table.Unique("user_id", "mission_id")
		table.Index("user_id", "updated_at")
		table.Index("updated_at")
	})
}
