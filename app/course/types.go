// Package course holds the curriculum and mission-run domain: the shapes stored in JSON
// columns and the grading logic that works on them.
package course

// Option and Question keep the shape the hosted edition stored: runs snapshot questions,
// so renaming a field would orphan live runs.
type Option struct {
	Label    string `json:"label"`
	Feedback string `json:"feedback"`
}

type Question struct {
	ID      string   `json:"id"`
	Prompt  string   `json:"prompt"`
	Options []Option `json:"options"`
	Example string   `json:"example"`
}

type Topic struct {
	ID       string     `json:"id"`
	Label    string     `json:"label"`
	Readings [][]string `json:"readings,omitempty"`
}

// Summary is the public part of a mission, safe to send before any answer is given.
type Summary struct {
	ID        string     `json:"id"`
	Title     string     `json:"title"`
	Track     string     `json:"track"`
	Topic     string     `json:"topic"`
	Mode      int        `json:"mode"`
	Brief     string     `json:"brief"`
	Readings  [][]string `json:"readings"`
	CaseStudy bool       `json:"caseStudy"`
	Count     int        `json:"count"`
}

// Step is one question of a run, with the shuffled option order and the learner's choice (-1 before answering).
type Step struct {
	Question Question `json:"question"`
	Order    []int    `json:"order"`
	Selected int      `json:"selected"`
}

type ChangeCount struct {
	Added   int `json:"added"`
	Updated int `json:"updated"`
}
