from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether)

INK=colors.HexColor('#12181F'); MUT=colors.HexColor('#5D6B7A'); LINE=colors.HexColor('#D8DEE6')
ACC=colors.HexColor('#0E7C6B'); PALE=colors.HexColor('#F4F7F6')

H1=ParagraphStyle('H1',fontName='Helvetica-Bold',fontSize=19,leading=22,textColor=INK,spaceAfter=4)
KICK=ParagraphStyle('KICK',fontName='Helvetica-Bold',fontSize=8.6,leading=11,textColor=ACC,spaceAfter=6)
H2=ParagraphStyle('H2',fontName='Helvetica-Bold',fontSize=11,leading=13,textColor=INK,spaceBefore=11,spaceAfter=4)
H3=ParagraphStyle('H3',fontName='Helvetica-Bold',fontSize=9.6,leading=12,textColor=ACC,spaceBefore=7,spaceAfter=2)
B=ParagraphStyle('B',fontName='Helvetica',fontSize=9.3,leading=13.4,textColor=INK,spaceAfter=5)
BUL=ParagraphStyle('BUL',parent=B,leftIndent=11,bulletIndent=2,spaceAfter=3)
SM=ParagraphStyle('SM',fontName='Helvetica',fontSize=8.2,leading=11,textColor=MUT,spaceAfter=3)
FOOT=ParagraphStyle('FOOT',fontName='Helvetica',fontSize=7.6,textColor=MUT)

def head(c,d):
    c.saveState()
    c.setFont('Helvetica-Bold',7.6); c.setFillColor(ACC)
    c.drawString(0.72*inch,10.42*inch,'AGENCY IGNITE 360  ·  EPIC INTEGRATION')
    c.setFont('Helvetica',7.6); c.setFillColor(MUT)
    c.drawRightString(7.78*inch,10.42*inch,'LNL Solutions  ·  December 2, 2026')
    c.setStrokeColor(LINE); c.setLineWidth(.6); c.line(0.72*inch,10.32*inch,7.78*inch,10.32*inch)
    c.setFont('Helvetica',7.4); c.setFillColor(MUT)
    c.drawString(0.72*inch,0.55*inch,'LNL Solutions  ·  lnlsolutions.cc  ·  lnlsolutions@proton.me  ·  (480) 274-2363')
    c.drawRightString(7.78*inch,0.55*inch,'Page %d'%d.page)
    c.restoreState()

def tbl(rows, widths, header=True):
    t=Table(rows,colWidths=widths)
    st=[('VALIGN',(0,0),(-1,-1),'TOP'),('GRID',(0,0),(-1,-1),.5,LINE),
        ('LEFTPADDING',(0,0),(-1,-1),6),('RIGHTPADDING',(0,0),(-1,-1),6),
        ('TOPPADDING',(0,0),(-1,-1),4.5),('BOTTOMPADDING',(0,0),(-1,-1),4.5),
        ('FONTNAME',(0,0),(-1,-1),'Helvetica'),('FONTSIZE',(0,0),(-1,-1),8.3),
        ('TEXTCOLOR',(0,0),(-1,-1),INK)]
    if header:
        st+=[('BACKGROUND',(0,0),(-1,0),PALE),('FONTNAME',(0,0),(-1,0),'Helvetica-Bold')]
    t.setStyle(TableStyle(st)); return t

def box(txt):
    t=Table([[Paragraph(txt,ParagraphStyle('bx',parent=B,fontSize=8.8,leading=12.6))]],colWidths=[7.06*inch])
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),PALE),('BOX',(0,0),(-1,-1),.6,colors.HexColor('#BFD8D3')),
        ('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),
        ('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
    return t

S=[]
# ---------------- PAGE 1: position statement ----------------
S.append(Paragraph('POSITION STATEMENT  ·  FOR APPLIED SYSTEMS AND ASNOA',KICK))
S.append(Paragraph('Agency Ignite 360 integrates with Epic. It does not replace it.',H1))
S.append(Paragraph('One page, so there is no ambiguity about what we are asking for or what Cardinal keeps.',B))
S.append(box('<b>The short version.</b> Ignite is a workflow, sales and AI layer that runs on top of Applied Epic. Epic remains the agency management system of record for customer, policy and servicing data. Cardinal keeps every Epic seat and its Epic subscription. Ignite reads and writes Epic data through an authorized channel and writes activity back to Epic, so the record of truth never leaves Epic.'))
S.append(Paragraph('What we are building',H2))
S.append(Paragraph('Agency Ignite 360 is Cardinal Insurance Group\'s own CRM and workflow platform: sales pipeline, client records, communications, AI assistance with approval gates and an audit log, renewals, documents, ACORD prefill and reporting. Producers and staff work in Ignite for the day to day. Epic keeps holding the book.',B))
S.append(Paragraph('What we are not asking for',H2))
for t in ['Not a replacement for Epic and not a competing agency management system.',
          'Not a reduction in Epic users. No seat is removed, downgraded or substituted, and Cardinal\'s Epic subscription continues unchanged.',
          'Not a bulk extraction of Epic data into another AMS, and not a resale or redistribution of Epic data to any third party.',
          'Not a distributor or reseller arrangement for Epic licensing. We are not selling Epic seats.']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('How the integration runs',H2))
S.append(tbl([['Element','How it works'],
 ['Channel','ASNOA\'s Constellations API suite, the authorized route into Allegiance and ASNOA\'s Enterprise deployment of Epic, and Applied\'s vendor certification program where Applied requires certification.'],
 ['Direction','Read and write. Accounts, policies, contacts, activities and documents, with activity and document writes landing back in Epic.'],
 ['Authentication','OAuth, per agency, credentials held in an encrypted server-side vault and never in client-side code.'],
 ['Tenant isolation','Multi-tenant by design. Cardinal\'s data is isolated at the data layer, and every read and write is attributed and logged.'],
 ['Data leaving Epic','None beyond the agency\'s own book, used to run that agency\'s workflows. No cross-agency sharing, no competing system of record.']],
 [1.35*inch,5.71*inch]))
S.append(Paragraph('Seat preservation, stated plainly',H2))
S.append(Paragraph('Daniel\'s concern is that the Applied SDK agreement restricts integrations that reduce Epic users or let another platform stand in for Epic. Ignite does neither. Every Epic user Cardinal licenses today stays licensed tomorrow, Epic stays the place servicing history and policy data live, and Ignite is where the work is done. If Applied wants that written into the agreement as a condition, we will sign it.',B))
S.append(Paragraph('Nothing is waiting on approval',H2))
S.append(Paragraph('Ignite is already designed to run on the nightly Epic book import, the same way the book lands today. The build starts now on that seam. When Constellations access and certification clear, the seam changes from the nightly import to the live API and the product does not change around it. Launch is February 1, 2027, and it does not move on this.',B))
S.append(PageBreak())

# ---------------- PAGE 2-3: certification packet ----------------
S.append(Paragraph('APPLIED VENDOR CERTIFICATION  ·  INTAKE PACKET',KICK))
S.append(Paragraph('What we will submit, and what is already in hand',H1))
S.append(Paragraph('Prepared so the certification conversation starts from a complete file rather than a blank form. Items marked open are being supplied by Cardinal or LNL and are noted rather than assumed.',B))
S.append(Paragraph('1. Vendor identity',H2))
S.append(tbl([['Field','Value'],
 ['Legal name','LNL Solutions'],
 ['Location','Arizona, United States'],
 ['Website','lnlsolutions.cc'],
 ['Primary contact','Kelsey T, owner'],
 ['Email / phone','lnlsolutions@proton.me  ·  (480) 274-2363'],
 ['Entity documents and EIN','Open, supplied with the application'],
 ['Insurance and E&O','Open, certificate supplied with the application']],
 [1.75*inch,5.31*inch]))
S.append(Paragraph('2. Product being certified',H2))
S.append(tbl([['Field','Value'],
 ['Product','Agency Ignite 360'],
 ['Type','Multi-tenant web platform, CRM and workflow layer for insurance agencies'],
 ['First agency','Cardinal Insurance Group, Gilbert, Arizona, an ASNOA affiliate on Enterprise Epic'],
 ['Deployment','Cloud, isolated tenant per agency, encrypted at rest and in transit'],
 ['Status','In build, launch February 1, 2027']],
 [1.75*inch,5.31*inch]))
S.append(Paragraph('3. Integration scope requested',H2))
S.append(tbl([['Object','Direction','Purpose'],
 ['Accounts and contacts','Read, write','Client record kept current, new prospects created'],
 ['Policies','Read, write','Coverage, carrier, premium and effective dates mirrored and updated'],
 ['Activities','Read, write','Calls, texts, notes and tasks written back as activity in Epic'],
 ['Documents','Read, write','Certificates, ID cards and signed forms attached to the Epic record'],
 ['Financials','Read','Commission and premium visibility for reporting, no write access'],
 ['Users and permissions','Read','Map Ignite roles to existing Epic users, no seat changes']],
 [1.5*inch,1.05*inch,4.51*inch]))
S.append(Paragraph('4. Security and data handling',H2))
for t in ['Encryption in transit and at rest, per-tenant data isolation, and role-based access aligned to Epic roles.',
          'API credentials held in an encrypted server-side vault. No credentials in browser code, no stored carrier credentials.',
          'Independent penetration test and remediation before any client PII lands, then annually.',
          'Full audit trail of every AI action and every write, with human approval gates on outbound communication and on record changes the agency chooses to gate.',
          'GLBA-aligned handling, documented incident response, and a written commitment that Epic data is never used to build a competing system of record.',
          'Open, supplied with the application: hosting environment detail, penetration test report, security questionnaire responses.']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('5. Support model',H2))
S.append(Paragraph('Named technical contact for integration issues, business-hours support with an escalation path, documented change control for API version changes, and a monthly integration health review with each agency on the platform.',B))
S.append(Paragraph('6. Commercial posture',H2))
S.append(Paragraph('Ignite is sold as software to agencies, priced per agency. It does not resell Epic, does not bundle Epic seats, and does not reduce what Applied bills. Cardinal\'s Epic subscription is untouched by this integration.',B))
S.append(Paragraph('7. Precedent we are asking to mirror',H2))
S.append(Paragraph('InsuredMine holds an authorized two-way Epic integration and is the closest comparison to what Ignite does. Sonant AI and Primaco hold Certified Integration Vendor status. We are asking Applied for the same class of access, under the same conditions, and we are asking ASNOA to route Cardinal\'s connection through Constellations in the interim.',B))
S.append(PageBreak())

# ---------------- PAGE 4: call checklist ----------------
S.append(Paragraph('CONSTELLATIONS  ·  CALL PREP',KICK))
S.append(Paragraph('Questions for Daniel Molinero, ASNOA',H1))
S.append(Paragraph('Short enough to work through in thirty minutes. Anything Daniel can answer in writing beforehand is one less thing on the call.',B))
S.append(Paragraph('Access and scope',H2))
for t in ['Which objects does Constellations expose today: accounts, policies, contacts, activities, documents, financials, users?',
          'Is it read only, or read and write? If write, which objects accept writes?',
          'Do writes land in Epic as normal user activity, with the agency user attributed?',
          'Are there fields or record types that are off limits, and is there anything we should never write?']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('Technical',H2))
for t in ['Authentication model: OAuth, API keys, per-agency credentials, and where tokens are stored.',
          'Rate limits, payload limits and pagination.',
          'Sync model: webhooks, polling, or scheduled batch, and how fresh is fresh.',
          'Is there a sandbox or test Epic we can develop against before touching production?',
          'API documentation and changelog, so we can design against the real contract.']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('Licensing and the Applied question',H2))
for t in ['Does Constellations access touch Epic user seats or Epic licensing in any way?',
          'Does using Constellations put Cardinal clearly inside Applied\'s SDK agreement, in Daniel\'s reading? If yes, can that be confirmed in writing?',
          'Does Cardinal need anything from Applied to authorize the connection, or does ASNOA carry that?',
          'If Ignite later serves other ASNOA agencies, does Constellations extend per agency, and what does that require?']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('Commercial and timeline',H2))
for t in ['Confirm the cost position: free for ASNOA agencies, nothing per call, nothing per seat.',
          'Who signs what, on which side, and how long that typically takes.',
          'What support ASNOA gives during build, and who our technical contact is after the call.',
          'Our constraint: launch is February 1, 2027, and we are building on the nightly book import until the API is live.']:
    S.append(Paragraph(t,BUL,bulletText='•'))
S.append(Paragraph('What we bring to the call',H2))
S.append(Paragraph('The one-page position statement, the certification packet outline, a working Ignite build to show, and the developer who will write the integration. We are asking for API docs and a sandbox, not a favor.',B))
S.append(PageBreak())

# ---------------- PAGE 5: what stays with Cardinal ----------------
S.append(Paragraph('THE DIVISION OF LABOR',KICK))
S.append(Paragraph('What Epic keeps, what Ignite owns',H1))
S.append(Paragraph('Useful for Daniel, and for John when he explains this internally.',B))
S.append(tbl([['Function','Lives in','Notes'],
 ['Customer and policy record','Epic','Ignite mirrors and writes back. Epic is authoritative.'],
 ['Servicing history','Epic','Activities written from Ignite appear in Epic.'],
 ['Documents of record','Epic','Ignite attaches; Epic stores.'],
 ['Commission and premium reporting','Epic','Ignite reads for dashboards.'],
 ['Sales pipeline and prospecting','Ignite','Nothing here belongs in Epic today.'],
 ['Client communication: calls, texts, email','Ignite','Telnyx numbers, recording, transcription, approval before send.'],
 ['AI assistance and automation','Ignite','Approval gates and a full audit log.'],
 ['Renewals, X-dates, cross-sell flags','Ignite','Written back to Epic as activity and tasks.'],
 ['ACORD prefill, certificates, ID cards','Ignite','Prefilled from verified records, never issued without review.'],
 ['Producer performance and reporting','Ignite','Reads Epic financials, adds the sales layer Epic does not have.']],
 [2.05*inch,0.85*inch,4.16*inch]))
S.append(Spacer(1,8))
S.append(box('<b>The line we will not cross.</b> Ignite never becomes the system of record for Cardinal\'s policies, never removes an Epic user, and never sells or moves Epic data to another agency or another platform. That is not a promise to be negotiated later. It is the architecture.'))
S.append(Paragraph('Sequence from here',H2))
S.append(tbl([['When','What happens'],
 ['Now','Build framework starts on the nightly Epic book import. No waiting.'],
 ['This week','Call with Daniel. API docs and sandbox requested.'],
 ['In parallel','Applied vendor certification packet filed, Constellations access requested for Cardinal.'],
 ['When access clears','Seam swaps from nightly import to live API. Product unchanged.'],
 ['February 1, 2027','Launch on schedule either way.']],
 [1.45*inch,5.61*inch]))

doc=BaseDocTemplate('/app/conversations/6a2d8230efffeedb38c97588/card/Ignite-Epic-Integration-Pack.pdf',pagesize=LETTER,
    leftMargin=0.72*inch,rightMargin=0.72*inch,topMargin=0.95*inch,bottomMargin=0.75*inch,
    title='Agency Ignite 360 - Epic Integration Pack',author='LNL Solutions')
doc.addPageTemplates([PageTemplate(id='p',frames=[Frame(doc.leftMargin,doc.bottomMargin,doc.width,doc.height,id='f')],onPage=head)])
doc.build(S)
print('built')
