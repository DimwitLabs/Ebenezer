package server

import (
	"net/http"
	"strings"
)

// rowChat reads a typed line as a row of the section. It saves nothing; the row comes back to be added through addRow.
func (s *Server) rowChat(w http.ResponseWriter, r *http.Request) error {
	u, sec, err := s.section(r)
	if err != nil {
		return err
	}
	if !s.askByUser.allow(u.ID) {
		return fail(http.StatusTooManyRequests, "that's a lot of messages for one hour; give me a little while")
	}
	var body struct {
		Message string            `json:"message"`
		Row     map[string]string `json:"row"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	msg := strings.TrimSpace(body.Message)
	if msg == "" || len(msg) > 500 {
		return fail(http.StatusBadRequest, "say it in up to 500 characters")
	}
	p, err := s.store.Portfolio(r.Context(), sec.PortfolioID, u.ID)
	if err != nil {
		return err
	}
	res, err := s.app.RowFromLine(r.Context(), p, sec, msg, body.Row)
	if err != nil {
		return s.aiFailure(r, u, err, "turn a line into a row", "Until then, fill the form.")
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

// metalRates gives today's rates per gram, the ones bullion is valued at, so the form can show a piece's metal value as it is typed.
func (s *Server) metalRates(w http.ResponseWriter, r *http.Request) error {
	if _, err := s.user(r); err != nil {
		return err
	}
	gold, silver, err := s.app.MetalRates(r.Context())
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]float64{"goldPerGram": gold, "silverPerGram": silver})
	return nil
}
