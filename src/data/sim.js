// sim.js - which contacts are on a SIM card - LuneOS Contacts app
//
// The SIM's contacts are those of the com.palm.sim accounts (one per SIM
// that has been in the phone; com.palm.service.contacts.sim keeps them).
// They are found by their accountId on com.palm.contact:1, which the app
// may read, and watched: the SIM service changes them when the SIM is read
// again. The list shows a badge on persons with one, and a SIM tab.

var
    ServiceRequest = require('enyo-webos/ServiceRequest'),
    accounts = require('./accounts'),
    rules = require('../util/accountRules');

var DB = "luna://com.palm.db";
var KIND = "com.palm.contact:1";

var sim = {
    ids: {},            // {contactId: true} for every contact on a SIM
    accountIds: [],     // the SIM accounts
    requests: [],
    generation: 0,
    listeners: [],
    signature: "",

    //* Reads the SIM accounts' contact ids again, watching each account's query.
    load: function () {
        sim.requests.forEach(function (inRequest) { inRequest.cancel(); });
        sim.requests = [];
        var generation = ++sim.generation, accountIds = rules.simAccountIds(accounts.list),
            ids = {}, left = accountIds.length;
        sim.accountIds = accountIds;
        if (!left) {
            sim.set({});
            return;
        }
        function finished() {
            if (--left === 0) {
                sim.set(ids);
            }
        }
        accountIds.forEach(function (inAccountId) {
            function page(inNext) {
                var watching = !inNext;
                var request = new ServiceRequest({service: DB, method: "find", subscribe: watching});
                if (watching) {
                    sim.requests.push(request);
                }
                request.response(function (inSender, inResponse) {
                    if (generation !== sim.generation) {
                        return;
                    }
                    if (inResponse.fired) {
                        sim.load();
                        return;
                    }
                    (inResponse.results || []).forEach(function (inC) { ids[inC._id] = true; });
                    if (inResponse.next) {
                        page(inResponse.next);
                    } else {
                        finished();
                    }
                });
                request.error(function (inSender, inError) {
                    if (generation !== sim.generation) {
                        return;
                    }
                    console.warn("sim: find failed:", inError.errorCode, inError.errorText);
                    finished();
                });
                var query = {from: KIND, where: [{prop: "accountId", op: "=", val: inAccountId}], select: ["_id"]};
                if (inNext) {
                    query.page = inNext;
                }
                request.go(watching ? {query: query, watch: true} : {query: query});
            }
            page(null);
        });
    },
    set: function (inIds) {
        var signature = sim.accountIds.join(",") + "|" + Object.keys(inIds).sort().join(",");
        sim.ids = inIds;
        if (signature === sim.signature) {
            return;
        }
        sim.signature = signature;
        sim.listeners.forEach(function (inFn) { inFn(); });
    },
    //* True when there is a SIM account, so the list offers its tab.
    available: function () {
        return sim.accountIds.length > 0;
    },
    //* True when one of a person record's contacts is on a SIM.
    has: function (inPerson) {
        return rules.onSim(inPerson, sim.ids);
    },
    onChange: function (inFn) {
        sim.listeners.push(inFn);
    }
};

if (window.PalmSystem) {
    accounts.onChange(sim.load);
}

module.exports = sim;
