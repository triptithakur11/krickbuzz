# How the difficult parts work

Numbers here were measured on a laptop with local Postgres and Redis, with the test clients on the same machine. Expect network time on top.

## How does a reconnecting fan get missed balls?

Every ball has a sequence number, `seq`, that goes up by one and never repeats.
The phone remembers the last one it saw.

1. The phone reconnects with `/ws?matchId=demo&since=57`.
2. The server marks that connection as *replaying*. Live messages for it go into
   a waiting list.
3. It reads balls after 57 from the database, 200 at a time, and sends them.
4. When there are none left, it sends the waiting list, skipping any ball already
   sent, and the connection becomes live.

The connection is registered *before* the first database read. That matters: the
other way round, a ball bowled between the read and the registration is lost.

Two more protections:

- **Holes.** If a live ball is more than one ahead of the last one sent, the
  server fetches the missing balls first. This covers lost Redis messages.
- **Slow phones.** The server waits for a phone to take what it has been sent
  before reading more. One that falls 8 MB behind is cut off, and comes back with
  its `seq`.

Tested by cutting off a third of 50 clients for 7 seconds, and by killing one of
two servers mid-match. Nobody missed a ball or got one out of order.

| 50 clients, two instances | p50 | p95 | max |
|---|---|---|---|
| Normal | 6 ms | 11 ms | 12 ms |
| One instance killed | 5 ms | 10 ms | 11 ms |
| Redis stopped | 7 ms | 340 ms | 349 ms |

Those are times from the ball being stored to a client receiving it.

## How do you stop the AI inventing stats?

**It never writes a number.** Asking it not to isn't enough, so it isn't given the chance.

**Ask the match.** `stats.mjs` works out the scorecard from stored balls.
`facts.js` turns that into finished sentences, each with an id:

> `i1_top_scorer`: India's top scorer is Virat Kohli with 53 off 46 balls...

Gemini gets the question and the sentences, and returns only a list of ids. We
print those sentences. An id that doesn't exist is ignored. If the list is empty,
the fan is told the data can't answer that. A prompt injection can at worst pick
the wrong true sentence.

Common questions, such as top scorer or target, are matched by simple rules and
don't need Gemini at all.

**Commentary.** Every ball goes out with a line written by our code. Gemini then
rewrites them five at a time, and `grounding.js` checks each one. It rejects any
number except the runs off that ball, any name not involved, the wrong event, and
anything we don't record, such as the shot or the crowd. If a line fails, ours stays.

**Innings summary.** Code prepares about six moments. Gemini chooses three and
writes a sentence or two containing no numbers.

What this can't catch: a sentence with no numbers can still be a bit generous,
like "a strong partnership" for a modest one.

## What breaks first at 100,000 fans?

**Sending each ball to everyone.** One ball becomes 100,000 messages every 2.5
seconds, about 40,000 a second. One Node process has one thread for that. We
measured 4,000 fans on one instance at 48 ms (p95) and 52 ms at worst. We haven't
tested further, so the number of instances needed is an estimate: at a cautious
5,000 to 10,000 each, 10 to 20.

After that, in order:

1. **Everyone reconnecting together** after a server restarts. Phones wait a
   random, growing time before retrying, and old balls are cached in memory, but
   recent ones come from the database. Next step: keep the last few hundred balls
   in memory too.
2. **The end of each over.** Every phone refreshes its points. That is spread over
   two seconds, which is still 50,000 requests a second. Next step: send each fan
   their result over the socket.
3. **Chat.** At that size nobody can read it, and every message goes to everyone.
   Next step: split it into rooms.
4. **AI quota.** Doesn't grow with fans for commentary, but does for chat and
   questions. When it runs out, the word filter and rules take over.

The simulator isn't on the list. It writes one ball every 2.5 seconds however many
people watch.

## Other questions worth being ready for

**Does the match run when nobody is there?** No. It pauses after 10 minutes with no
open connection and no API request, and the next visitor starts it again from the same
ball. That saves database hours, storage and AI quota. Health checks don't count as visits.

**With two servers, why isn't each ball bowled twice?** Both try. Each locks the
match row first, and the one that gets it second sees a ball was just bowled and
waits. If one server dies, the other carries on without any switchover.

**How is a prediction locked?** Saving one takes a shared lock on the match row, and
bowling needs an exclusive lock. So the over can't start between checking and saving.
A unique index on fan, match, innings and over stops doubles, even in parallel.

**What if a side is bowled out before a predicted over?** The prediction is marked
void, and doesn't count either way.

**How are roles enforced?** The token only says who you are. The role is read from
the database on each request, so removing an admin works immediately. Logging out
makes all of that person's tokens invalid.

**Where is the token kept?** In `sessionStorage`, because the brief asks for bearer
tokens. A script injected into the page could read it, so the content security policy
only allows our own scripts, and React escapes everything fans type.

**What if Gemini is down?** The match, commentary, common questions and summaries carry
on. In chat, clear abuse is still blocked, and doubtful messages are held back with
"try again shortly".

**Why does a rate limit use Redis?** Otherwise a fan connected to two servers gets
double the limit. If Redis is down, each server limits by itself.
