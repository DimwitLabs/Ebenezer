package server

import (
	"errors"
	"net/http"
	"strings"

	"github.com/DimwitLabs/ebenezer/internal/app"
	"github.com/DimwitLabs/ebenezer/internal/kinds"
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
	res, err := s.app.RowFromLine(r.Context(), p, sec.Fields, "row", msg, body.Row)
	if err != nil {
		return s.aiFailure(r, u, err, "turn a line into a row", "Until then, fill the form.")
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

// cardChat reads a typed line as a credit card. It saves nothing; the card comes back to be added through saveCard.
func (s *Server) cardChat(w http.ResponseWriter, r *http.Request) error {
	u, p, err := s.portfolio(r)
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
	res, err := s.app.RowFromLine(r.Context(), p, kinds.CardFields, "card", msg, body.Row)
	if err != nil {
		return s.aiFailure(r, u, err, "turn a line into a card", "Until then, fill the form.")
	}
	writeJSON(w, http.StatusOK, cardRead(res))
	return nil
}

// sectionChat reads a typed line as a section of the person's own. It saves nothing; the section comes back to be added through addSection.
func (s *Server) sectionChat(w http.ResponseWriter, r *http.Request) error {
	u, p, err := s.portfolio(r)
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
	res, err := s.app.RowFromLine(r.Context(), p, kinds.SectionFields, "section", msg, body.Row)
	if err != nil {
		return s.aiFailure(r, u, err, "turn a line into a section", "Until then, fill the form.")
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

// cardRead offers a told card for adding only if saving it would pass, and says what is wrong otherwise. A card with no kind
// said is a credit card, shown as one so nothing is assumed out of sight.
func cardRead(res app.RowReply) app.RowReply {
	if len(res.Row) == 0 {
		return res
	}
	if res.Row["kind"] == "" {
		res.Row["kind"] = "credit"
	}
	var refused *apiError
	if _, err := cardRow(res.Row).card(); res.Ready && errors.As(err, &refused) {
		res.Ready = false
		res.Reply = "I can't add that yet: " + refused.message + "."
	}
	return res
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
