export default function Reports() {
  return (
    <>
      <h1>Excel Reports</h1>
      <div className="card">
        <p>The workbook is generated from the live database every time you download it, so it always includes the latest matches.</p>
        <p className="muted">Sheets: Dashboard · Player Statistics · Match History · Individual Match Analysis · Data Records · Player Registry · Tournament Analysis. Player Statistics, Match History and Individual Match Analysis use formulas over Data Records. Native Excel charts are not included (see README); use the web dashboard for charts.</p>
        <a className="btn primary" href="/api/export">Download .xlsx</a>
      </div>
    </>
  );
}
