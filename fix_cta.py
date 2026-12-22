import io

pages = ['cardinal.html','about.html','coverage.html','service.html','contact.html','cardinal-quote.html']

subs = [
 ('<h2>Come sit down with us.</h2>',
  '<h2>Let us get a review on the calendar.</h2>'),
 ('<p class="sub">Free review, no fees, no pressure. If what you have is already good, we will tell you that too.</p>',
  '<p class="sub">Fifteen minutes by phone or Zoom, whichever is easier, and in person only if that is what you want. Free review, no fees, no pressure. If what you have is already good, we will tell you that too.</p>'),
 ('>Book my free review<', '>Schedule a review<'),
 ('<h2 id="leadTitle">Let&#39;s book your free consultation</h2>',
  '<h2 id="leadTitle">Let us get your review on the calendar</h2>'),
 ("<h2 id=\"leadTitle\">Let's book your free consultation</h2>",
  '<h2 id="leadTitle">Let us get your review on the calendar</h2>'),
 ('<p>Five questions. No fees, no obligation.</p>',
  '<p>Five questions, then we book a time. Phone or Zoom by default.</p>'),
 ('<p>We will call you at the time you picked. If it is urgent, call us right now.</p>',
  '<p>We will call you at the time you picked, or send a Zoom link if you asked for one. In person only if it helps. If it is urgent, call us right now.</p>'),
 ('<h2>Book your free consultation</h2>', '<h2>Book your free review</h2>'),
 ('<div class="hint">About sixty seconds. We call you at the time you pick.</div>',
  '<div class="hint">About sixty seconds. We call or send a Zoom link at the time you pick.</div>'),
 ('<p class="lede">Call the office, book a free review, or send us the details and pick a time.',
  '<p class="lede">Call, or pick a time and we will meet by phone or Zoom. In person if that is easier for you.'),
]

for f in pages:
    s = io.open(f, encoding='utf-8').read()
    hits = 0
    for a, b in subs:
        if a in s:
            s = s.replace(a, b)
            hits += 1
    io.open(f, 'w', encoding='utf-8').write(s)
    print(f, 'replacements', hits)
