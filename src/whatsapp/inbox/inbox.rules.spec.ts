import {
  answerBlock,
  contentOf,
  firstWords,
  isLate,
  momentOf,
  shortName,
} from "./inbox.rules";

describe("WA-010 what is kept of a message", () => {
  it("reads plain text, and text inside a disappearing message", () => {
    expect(contentOf({ conversation: "كم سعر الباقة؟" })).toEqual({
      kind: "TEXT",
      text: "كم سعر الباقة؟",
    });
    expect(
      contentOf({
        ephemeralMessage: {
          message: { extendedTextMessage: { text: "مرحباً" } },
        },
      }),
    ).toEqual({ kind: "TEXT", text: "مرحباً" });
  });

  it("keeps the kind and the caption of a file, never the file", () => {
    expect(
      contentOf({
        imageMessage: { caption: "إيصال", url: "x", mediaKey: "y" },
      }),
    ).toEqual({ kind: "IMAGE", text: "إيصال" });
    expect(contentOf({ audioMessage: { seconds: 4 } })).toEqual({
      kind: "AUDIO",
      text: null,
    });
    expect(
      contentOf({
        documentWithCaptionMessage: {
          message: { documentMessage: { caption: "عقد" } },
        },
      }),
    ).toEqual({ kind: "DOCUMENT", text: "عقد" });
    expect(contentOf({ pollCreationMessage: {} })).toEqual({
      kind: "OTHER",
      text: null,
    });
  });

  it("leaves out what nobody wrote", () => {
    for (const message of [
      null,
      undefined,
      {},
      { reactionMessage: { text: "👍" } },
      { protocolMessage: { type: 0 } },
      { senderKeyDistributionMessage: {} },
      { conversation: "" },
    ])
      expect(contentOf(message)).toBeNull();
  });

  it("reads the moment as a number or as a 64-bit object", () => {
    const day = new Date("2027-01-02T08:00:00.000Z");
    expect(momentOf(day.getTime() / 1000)).toEqual(day);
    expect(momentOf({ toNumber: () => day.getTime() / 1000 })).toEqual(day);
    expect(momentOf(undefined)).toBeNull();
    expect(momentOf("soon")).toBeNull();
  });

  it("shortens the words for the list and the name", () => {
    expect(firstWords(" a\n  b ")).toBe("a b");
    expect(firstWords("ش".repeat(500))).toHaveLength(200);
    expect(shortName("   ")).toBeNull();
    expect(shortName(" سارة  علي ")).toBe("سارة علي");
  });
});

describe("WA-010 when to answer", () => {
  const now = new Date("2027-01-02T12:00:00.000Z");
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  it("is late once the club's minutes have passed", () => {
    expect(isLate(null, 60, now)).toBe(false);
    expect(isLate(ago(59), 60, now)).toBe(false);
    expect(isLate(ago(60), 60, now)).toBe(true);
  });

  it("answers whoever agreed, whoever wrote within a day, and never whoever stopped the messages", () => {
    const none = { granted: false, consentId: null };
    expect(
      answerBlock({ granted: true, consentId: null }, null, now),
    ).toBeNull();
    expect(answerBlock(none, ago(23 * 60), now)).toBeNull();
    expect(answerBlock(none, ago(24 * 60), now)).toBe("NO_CONSENT");
    expect(answerBlock(none, null, now)).toBe("NO_CONSENT");
    expect(answerBlock({ granted: false, consentId: "c1" }, ago(1), now)).toBe(
      "STOPPED",
    );
  });
});
