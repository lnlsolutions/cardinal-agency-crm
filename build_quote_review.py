#!/usr/bin/env python3
"""Builds the Cardinal quote panel review PDF from the 18 quote records Kelsey sent."""
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph,
                                Spacer, Table, TableStyle, KeepTogether)

OUT = 'Cardinal-Quote-Panel-Review.pdf'
NAVY = colors.HexColor('#12233f')
BLUE = colors.HexColor('#2563eb')
GOLD = colors.HexColor('#b98a2f')
INK = colors.HexColor('#1b2430')
MUTED = colors.HexColor('#5b6779')
RULE = colors.HexColor('#dfe5ee')
BG = colors.HexColor('#f5f7fb')

base = ParagraphStyle('base', fontName='Helvetica', fontSize=9.4, leading=13.2,
                      textColor=INK, alignment=TA_LEFT, spaceAfter=5)
small = ParagraphStyle('small', parent=base, fontSize=8.2, leading=11.4, textColor=MUTED)
h1 = ParagraphStyle('h1', fontName='Helvetica-Bold', fontSize=19, leading=23,
                    textColor=NAVY, spaceAfter=2)
sub = ParagraphStyle('sub', parent=base, fontSize=9.6, textColor=MUTED, spaceAfter=10)
h2 = ParagraphStyle('h2', fontName='Helvetica-Bold', fontSize=10.6, leading=14,
                    textColor=NAVY, spaceBefore=9, spaceAfter=4)
body = ParagraphStyle('body', parent=base)
bullet = ParagraphStyle('bullet', parent=base, leftIndent=11, bulletIndent=2, spaceAfter=4)
cell = ParagraphStyle('cell', parent=base, fontSize=8.4, leading=10.6, spaceAfter=0)
cellb = ParagraphStyle('cellb', parent=cell, fontName='Helvetica-Bold')
cellr = ParagraphStyle('cellr', parent=cell, alignment=2)
cellrb = ParagraphStyle('cellrb', parent=cellr, fontName='Helvetica-Bold')


def rule():
    t = Table([['']], colWidths=[7.0 * inch], rowHeights=[0.6])
    t.setStyle(TableStyle([('LINEABOVE', (0, 0), (-1, -1), 0.7, RULE)]))
    return t


def page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, 10.42 * inch, 8.5 * inch, 0.06 * inch, stroke=0, fill=1)
    canvas.setFont('Helvetica', 7.6)
    canvas.setFillColor(MUTED)
    canvas.drawString(0.75 * inch, 0.55 * inch,
                      'Cardinal Insurance Group  ·  quote panel review  ·  prepared for John Chleboun')
    canvas.drawRightString(7.75 * inch, 0.55 * inch, f'Page {doc.page} of 2')
    canvas.restoreState()


doc = BaseDocTemplate(OUT, pagesize=LETTER,
                      leftMargin=0.75 * inch, rightMargin=0.75 * inch,
                      topMargin=0.62 * inch, bottomMargin=0.78 * inch,
                      title='Cardinal Insurance Group - Quote Panel Review',
                      author='LNL Solutions')
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id='f')
doc.addPageTemplates([PageTemplate(id='p', frames=[frame], onPage=page)])

S = []
S.append(Paragraph('Quote panel review', h1))
S.append(Paragraph('What 17 recent quote documents from Chleboun Insurance Agency say about the carriers '
                   'Cardinal actually writes, and what changes in the Ignite quote workbench as a result.', sub))
S.append(rule())
S.append(Spacer(1, 7))

S.append(Paragraph('1. What was reviewed', h2))
S.append(Paragraph('Seventeen quote PDFs plus one screen capture from AgencyMVP: 18 quote records covering '
                   '11 households, dated 20 October to 30 November 2026. Together they carry '
                   '<b>$41,753 of quoted premium</b> ($44,121 once the three six-month terms are annualised), '
                   'an average of $2,320 per quote.', body))
S.append(Paragraph('Every record is a personal line. There is no commercial quote in the batch: '
                   '10 auto, 3 homeowners, 3 personal umbrella, 1 excess personal liability and '
                   '1 collector vehicle.', body))

S.append(Paragraph('2. Carrier share of the batch', h2))
rows = [[Paragraph('Carrier', cellb), Paragraph('Quotes', cellrb), Paragraph('Quoted premium', cellrb),
         Paragraph('Lines quoted', cellb), Paragraph('Share of quotes', cellrb)]]
data = [
    ('Foremost (Farmers)', '7', '$11,312', 'Auto, homeowners, umbrella', '39%'),
    ('Safeco (Liberty)', '4', '$20,709', 'Auto, homeowners', '22%'),
    ('Progressive', '2', '$5,109', 'Auto', '11%'),
    ('Travelers', '1', '$2,251', 'Auto', '6%'),
    ('Mount Vernon Fire / USLI', '1', '$817', 'Excess personal liability', '6%'),
    ('GEICO', '1', '$713', 'Auto', '6%'),
    ('Markel / PersonalUmbrella.com', '1', '$468', 'Personal umbrella', '6%'),
    ('Hagerty', '1', '$374', 'Collector vehicle', '6%'),
    ('Total', '18', '$41,753', '', '100%'),
]
for r in data:
    rows.append([Paragraph(r[0], cell), Paragraph(r[1], cellr), Paragraph(r[2], cellr),
                 Paragraph(r[3], cell), Paragraph(r[4], cellr)])
t = Table(rows, colWidths=[2.15 * inch, 0.65 * inch, 1.05 * inch, 2.35 * inch, 0.8 * inch])
t.setStyle(TableStyle([
    ('BACKGROUND', (0, 0), (-1, 0), BG),
    ('LINEBELOW', (0, 0), (-1, 0), 0.7, RULE),
    ('LINEBELOW', (0, 1), (-1, -2), 0.4, RULE),
    ('LINEABOVE', (0, -1), (-1, -1), 0.7, NAVY),
    ('BACKGROUND', (0, -1), (-1, -1), BG),
    ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ('TOPPADDING', (0, 0), (-1, -1), 4.2),
    ('BOTTOMPADDING', (0, 0), (-1, -1), 4.2),
    ('LEFTPADDING', (0, 0), (-1, -1), 6),
    ('RIGHTPADDING', (0, 0), (-1, -1), 6),
]))
S.append(t)

S.append(Paragraph('3. What the batch shows', h2))
for b in [
    '<b>Foremost is the workhorse.</b> Seven of 18 records across auto, homeowners and umbrella. The workbench '
    'currently describes Foremost as manufactured home only, which is wrong; its appetite has been corrected to '
    'standard personal lines.',
    '<b>Safeco carries half the premium.</b> Four quotes worth $20,709, including the two largest auto quotes in '
    'the batch ($10,963 for five rated drivers and $6,856 on a multi-vehicle household with a motorhome).',
    '<b>The book is personal lines.</b> Nothing commercial appears, so a workbench ordered around commercial and '
    'specialty markets does not reflect how this agency actually quotes.',
    '<b>Umbrella is a second-look line.</b> Three umbrella quotes plus one excess liability quote, and neither '
    'Markel nor Mount Vernon Fire is on the current panel.',
    '<b>Bundling is the motion.</b> Three of 11 households were quoted auto and home with the same carrier '
    '(Fitzpatrick on Foremost, Burnette on Safeco, Smith on Foremost), and Fitzpatrick also took an umbrella and '
    'an excess quote. The cross-sell is where the premium stacks.',
    '<b>Geography is East Valley.</b> Ten of 11 households sit in Gilbert, Mesa, Chandler, Queen Creek, Apache '
    'Junction, San Tan Valley or Scottsdale, with one in Snowflake.',
]:
    S.append(Paragraph(b, bullet, bulletText='•'))

S.append(KeepTogether([Paragraph('4. What this batch cannot tell us', h2),
    Paragraph('Every document here is a quote, not a sale. Hit ratio, which carrier actually wins, and how '
                   'often the cheapest market is the one bound all need the bound side from Epic, not the quote '
                   'PDF. These are also single-carrier documents, so they do not show how many markets were '
                   'worked per lead. One file is an AgencyMVP screen capture rather than a carrier document, and '
                   'the $6,856 Safeco figure on it is read from the screen and should be confirmed before it is '
                   'used as a benchmark.', body)]))

S.append(KeepTogether([Paragraph('5. What changes in the workbench', h2),
    Paragraph('The market panel now leads with the carriers this agency actually quotes, and three carriers that '
              'were missing have been added.', body)]))
for b in [
    'Markets reordered to the carriers this agency quotes first: Foremost, Safeco, Progressive, Travelers and '
    'GEICO, then Openly, Nationwide, Chubb, Stillwater, Mercury, Bristol West, GAINSCO and Hartford.',
    'Added: Markel through PersonalUmbrella.com for personal umbrella, Mount Vernon Fire through USLI for excess '
    'personal liability on a non-admitted basis, and Hagerty for collector vehicles.',
    'Foremost appetite corrected from manufactured home only to standard personal lines, with umbrella and '
    'homeowners both live.',
    'Still needed from Epic: carrier codes for Safeco, Travelers, Markel, Mount Vernon, Hagerty and GEICO, so a '
    'quote written in Ignite lands on the right carrier record.',
]:
    S.append(Paragraph(b, bullet, bulletText='•'))

S.append(Spacer(1, 4))
S.append(Paragraph('6. What would sharpen this', h2))
S.append(Paragraph('Two things turn this from a quote census into a rating decision. First, bound or lost status '
                   'for each of these 18 records, or the Epic export that carries it, which gives win rate and '
                   'average premium by carrier and by line. Second, the remaining files if more are still coming, '
                   'and confirmation that these 18 are a representative slice of new business rather than a '
                   'hand-picked set. With both, the panel order stops being an estimate and becomes the markets '
                   'Ignite should try first on every new lead.', body))

doc.build(S)
print('wrote', OUT)
