from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle, PageBreak)

INK=colors.HexColor('#12181F'); MUT=colors.HexColor('#5D6B7A'); LINE=colors.HexColor('#D8DEE6')
ACC=colors.HexColor('#0E7C6B'); PALE=colors.HexColor('#F4F7F6')

H1=ParagraphStyle('H1',fontName='Helvetica-Bold',fontSize=18,leading=21,textColor=INK,spaceAfter=3)
KICK=ParagraphStyle('KICK',fontName='Helvetica-Bold',fontSize=8.4,leading=11,textColor=ACC,spaceAfter=5)
H2=ParagraphStyle('H2',fontName='Helvetica-Bold',fontSize=10.2,leading=12,textColor=INK,spaceBefore=9,spaceAfter=4)
B=ParagraphStyle('B',fontName='Helvetica',fontSize=9,leading=12.6,textColor=INK,spaceAfter=4)
Q=ParagraphStyle('Q',fontName='Helvetica',fontSize=8.9,leading=11.8,textColor=INK,spaceBefore=3.5)
NUM=ParagraphStyle('NUM',fontName='Helvetica-Bold',fontSize=8.9,leading=11.8,textColor=ACC)

def head(c,d):
    c.saveState()
    c.setFont('Helvetica-Bold',7.6); c.setFillColor(ACC)
    c.drawString(0.72*inch,10.44*inch,'CONSTELLATIONS  ·  TECHNICAL QUESTIONS')
    c.setFont('Helvetica',7.6); c.setFillColor(MUT)
    c.drawRightString(7.78*inch,10.44*inch,'LNL Solutions  ·  December 2, 2026')
    c.setStrokeColor(LINE); c.setLineWidth(.6); c.line(0.72*inch,10.34*inch,7.78*inch,10.34*inch)
    c.setFont('Helvetica',7.4); c.setFillColor(MUT)
    c.drawString(0.72*inch,0.55*inch,'LNL Solutions  ·  lnlsolutions.cc  ·  lnlsolutions@proton.me  ·  (480) 274-2363')
    c.drawRightString(7.78*inch,0.55*inch,'Page %d'%d.page)
    c.restoreState()

def qrow(n,text):
    t=Table([[Paragraph('%02d'%n,NUM),Paragraph(text,Q)]],colWidths=[0.32*inch,6.74*inch])
    t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),0),
        ('RIGHTPADDING',(0,0),(-1,-1),0),('TOPPADDING',(0,0),(-1,-1),0),('BOTTOMPADDING',(0,0),(-1,-1),0)]))
    return t

def answerline():
    t=Table([['']],colWidths=[6.74*inch],rowHeights=[11])
    t.setStyle(TableStyle([('LINEBELOW',(0,0),(-1,-1),.5,colors.HexColor('#E6EBF0')),
        ('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),0),
        ('TOPPADDING',(0,0),(-1,-1),0),('BOTTOMPADDING',(0,0),(-1,-1),0)]))
    return t

def box(txt):
    t=Table([[Paragraph(txt,ParagraphStyle('bx',parent=B,fontSize=8.6,leading=12.2))]],colWidths=[7.06*inch])
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),PALE),('BOX',(0,0),(-1,-1),.6,colors.HexColor('#BFD8D3')),
        ('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),
        ('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
    return t

Q_ACCESS=[
 'Which objects does Constellations expose today: accounts, policies, contacts, activities, documents, financials, users?',
 'Read only, or read and write? If write, which objects accept writes?',
 'Do writes land in Epic as normal user activity, attributed to the agency user who made them?',
 'Are any fields or record types off limits, and is there anything we should never write?',
 'How are documents handled: upload, attach to a client or policy, size limits, retention?',
]
Q_TECH=[
 'Authentication model: OAuth, API keys, per-agency credentials, and where tokens live.',
 'Rate limits, payload limits and pagination.',
 'Sync model: webhooks, polling or scheduled batch, and how fresh is fresh?',
 'Is there a sandbox or test Epic we can develop against before touching production?',
 'API documentation and changelog, and who we go to with technical questions?',
]
Q_LIC=[
 'Does Constellations access touch Epic user seats or Epic licensing in any way?',
 'Does using Constellations keep Cardinal inside Applied\u2019s SDK agreement, in Daniel\u2019s reading? If yes, can that be confirmed in writing?',
 'Does Cardinal need anything from Applied to authorize the connection, or does ASNOA carry that?',
 'If Ignite later serves other ASNOA agencies, does Constellations extend per agency, and what does that require?',
 'Does the Constellations agreement need anything from us: entity documents, E&O, security review?',
]
Q_COM=[
 'Confirm the cost position: free for ASNOA agencies, nothing per call, nothing per seat.',
 'Who signs what, on which side, and how long does that usually take?',
 'What support does ASNOA give during build, and who is our technical contact after the call?',
 'Any usage or write-back volume constraints that would affect a nightly sync plus real-time activity?',
 'Our timeline: build starts now on the nightly Epic book import and launch is February 1, 2027. What is a realistic date for Constellations to be live for Cardinal?',
]

S=[]
S.append(Paragraph('QUESTIONS FOR DANIEL MOLINERO  ·  ASNOA',KICK))
S.append(Paragraph('Constellations access for Agency Ignite 360',H1))
S.append(Paragraph('Put together by LNL\u2019s developer. If you can answer these before the call, or even give insight on the ones you can, we will come in far better prepared and we will not spend the call on discovery. Answer by number and we will take it from there.',B))
S.append(box('<b>Context in one line.</b> Ignite is Cardinal\u2019s CRM and workflow layer. Epic stays the system of record, Cardinal keeps every Epic seat, and Ignite reads and writes Epic data through Constellations with activity written back to Epic. We are asking for the authorized route in, not a way around Epic.'))

n=0
for title,group in (('Access and scope',Q_ACCESS),('Technical',Q_TECH),('Licensing and the Applied question',Q_LIC),('Commercial and timeline',Q_COM)):
    S.append(Paragraph(title,H2))
    for txt in group:
        n+=1
        S.append(qrow(n,txt))
        S.append(answerline())
    if title=='Technical':
        S.append(PageBreak())

S.append(Spacer(1,6))
S.append(box('<b>What we bring to the call.</b> A working Ignite build, the developer who will write the integration, a one-page position statement for Applied, and the certification packet. We are asking for API docs and a sandbox, not a favor.'))
S.append(Paragraph('If anything here is easier to answer in writing, send it over and we will mark it answered before we meet.',B))

doc=BaseDocTemplate('/app/conversations/6a2d8230efffeedb38c97588/card/Constellations-Questions-for-Daniel.pdf',pagesize=LETTER,
    leftMargin=0.72*inch,rightMargin=0.72*inch,topMargin=0.98*inch,bottomMargin=0.72*inch,
    title='Constellations - Questions for Daniel',author='LNL Solutions')
doc.addPageTemplates([PageTemplate(id='p',frames=[Frame(doc.leftMargin,doc.bottomMargin,doc.width,doc.height,id='f')],onPage=head)])
doc.build(S)
print('built',n,'questions')
