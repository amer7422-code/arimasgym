import { compareTrainers } from "./trainers-desk.service";

describe("TRN-TEAM-01 trainers compared", () => {
  it("counts the sessions that stand, the different members and the sales of each trainer", () => {
    const rows = compareTrainers(
      [
        { trainerId: "a", memberId: "m1", reversed: false },
        { trainerId: "a", memberId: "m1", reversed: false },
        { trainerId: "a", memberId: "m2", reversed: true },
        { trainerId: "b", memberId: "m3", reversed: false },
        { trainerId: "b", memberId: "m4", reversed: false },
        { trainerId: "b", memberId: "m5", reversed: false },
        { trainerId: null, memberId: "m6", reversed: false },
      ],
      [
        { trainerId: "a", isRenewal: true },
        { trainerId: "c", isRenewal: false },
        { trainerId: null, isRenewal: false }, // nobody's sale is no row
      ],
      (id) => `Trainer ${id}`,
    );
    expect(rows).toEqual([
      {
        trainerId: "b",
        trainerName: "Trainer b",
        sessions: 3,
        takenBack: 0,
        members: 3,
        newSubscriptions: 0,
        renewals: 0,
      },
      {
        trainerId: "a",
        trainerName: "Trainer a",
        sessions: 2,
        takenBack: 1,
        members: 1,
        newSubscriptions: 0,
        renewals: 1,
      },
      {
        trainerId: null,
        trainerName: null,
        sessions: 1,
        takenBack: 0,
        members: 1,
        newSubscriptions: 0,
        renewals: 0,
      },
      {
        trainerId: "c",
        trainerName: "Trainer c",
        sessions: 0,
        takenBack: 0,
        members: 0,
        newSubscriptions: 1,
        renewals: 0,
      },
    ]);
  });
});
