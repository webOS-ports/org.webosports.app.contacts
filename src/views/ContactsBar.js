/* ContactsBar.js - lists of All and Favorite contacts - org.webosports.app.contacts */

var
    kind = require('enyo/kind'),
    FittableRows = require('layout/FittableRows'),
    Toolbar = require('onyx/Toolbar'),
    SearchField = require('./SearchField'),
    RadioGroup = require('onyx/RadioGroup'),
    Button = require('onyx/Button'),
    Spinner = require('onyx/Spinner'),
    Scroller = require('enyo/Scroller'),
    AllPersonCollection = require('../data/AllPersonCollection'),
    presence = require('../data/presence'),
    sim = require('../data/sim'),
    reach = require('../util/reach'),
    LegacySelect = require('./LegacySelect'),
    accounts = require('../data/accounts'),
    gal = require('../data/gal'),
    galRules = require('../util/gal'),
    PersonModel = require('../data/PersonModel'),
    ContactsList = require('./ContactsList'),
    $L = require('enyo/i18n').$L;

// The global address list is searched automatically as you type: wait this
// long (ms) after the last keystroke before asking the accounts, so a word
// is not a request per letter, and only once the query is at least this many
// characters - a single letter matches far too much of a directory.
var GAL_SEARCH_DELAY = 500;
var GAL_MIN_QUERY = 2;


module.exports = kind({
    name: "ContactsBar",
    kind: FittableRows,
    style: "text-align:center;",
    fit: true,
    published: {
        globalPersonCollection: null
    },
    events: {
        onSelected: "",
        onAddFavorite: "",
        onAddContact: ""
    },
    components: [
        // The legacy list's light bar: the two tabs across its whole width,
        // and the search on a row of its own under it.
        {
            name: "tabsToolbar",
            kind: Toolbar,
            classes: "legacy-toolbar contacts-tabs-toolbar",
            components: [
                {
                    name: "tabs",
                    kind: RadioGroup,
                    classes: "legacy-radiogroup",
                    controlClasses: "legacy-radiobutton",
                    onActivate: "paneChange",
                    components: [
                        { name: "0", content: $L("All"), favorites: false, active: true },
                        { name: "1", content: $L("Favorites"), favorites: true },
                        // Only with a SIM account: the persons with a contact on a SIM.
                        { name: "2", content: $L("SIM"), sim: true, showing: false }
                    ]
                }
            ]
        },
        // Named as the field it replaced: the bindings and the tests know it so.
        { name: "inputSearchStretch", kind: SearchField, placeholder: $L("Search"), onkeydown: 'inputKeydown',
            onFilterTap: "filterTap" },
        // The filter in use (only contacts on WhatsApp, ...): tap to show everyone again.
        { name: "reachChip", classes: "contacts-filter-chip", showing: false, ontap: "clearReachTap",
            attributes: {role: "button"}, components: [
                { name: "reachChipLabel", tag: "span", classes: "contacts-filter-chip-label" },
                { tag: "span", classes: "contacts-filter-chip-clear" }
            ]},
        // Why the list is empty: no contacts, no favourites, or no match.
        { name: "message", classes: "contacts-list-message", showing: false },
        { name: "allContactsList", kind: ContactsList, fit: true, collection: new AllPersonCollection(), ontap: "selectPerson" },
        // While searching All, with an account that has a global address
        // list: search it too, as the legacy list's GAL section.
        { name: "galBox", classes: "gal-box", showing: false, components: [
            { classes: "gal-divider", content: $L("GLOBAL ADDRESS LOOKUP") },
            // Searched automatically as you type (searchTextChanged); the
            // spinner shows while the accounts are being asked.
            { name: "galSpinner", kind: Spinner, classes: "onyx-light gal-spinner", showing: false },
            { name: "galScroller", kind: Scroller, classes: "gal-results", touch: true, horizontal: "hidden", showing: false,
                components: [{ name: "galList", ontap: "galResultTap" }]},
            { name: "galMessage", classes: "gal-message", showing: false }
        ]},
        // The legacy list's light bar at the bottom: Add Contact on All,
        // Add Favorite on Favorites.
        { name: "listToolbar", kind: Toolbar, classes: "legacy-toolbar legacy-footer list-pane-footer", components: [
            { name: "addContactBtn", kind: Button, content: $L("Add Contact"), ontap: "addContactTap" },
            { name: "addFavoriteBtn", kind: Button, content: $L("Add Favorite"), showing: false, ontap: "addFavoriteTap" }
        ]}
    ],

    bindings: [
        {from: "$.inputSearchStretch.value", to: "$.allContactsList.collection.searchText"},
        {from: "$.inputSearchStretch.value", to: "searchText"},
        {from: "globalPersonCollection", to: "$.allContactsList.collection.globalPersonCollection"}
    ],

    paneChange: function (inSender, inEvent) {
        if (inEvent.originator.getActive()) {
            var collection = this.$.allContactsList.collection, onSim = !!inEvent.originator.sim;
            collection.set('sim', onSim);
            collection.set('favorites', !!inEvent.originator.favorites);
            this.$.addFavoriteBtn.set("showing", !!inEvent.originator.favorites);
            // New contacts never go to the SIM: no Add Contact on its tab.
            this.$.addContactBtn.set("showing", !inEvent.originator.favorites && !onSim);
            // Favorites draws big pictures and no letters (contacts.css .favorites).
            this.$.allContactsList.addRemoveClass("favorites", !!inEvent.originator.favorites);
            // and has no search, as the legacy Favorites, and no filter
            this.$.inputSearchStretch.set("showing", !inEvent.originator.favorites);
            this.showReach();
            this.resetGal();
        }
    },

    inputKeydown: function (inSender, inEvent) {
        var code = inEvent.charCode || inEvent.keyCode;
        if (code === 13 || code === 38 || code === 40) {
            inEvent.dispatchTarget.node.blur();
        }
    },

    create: function () {
        this.inherited(arguments);
        var collection = this.$.allContactsList.collection;
        ["add", "remove", "reset"].forEach(function (inEvent) {
            collection.on(inEvent, this.updateMessage, this);
        }, this);
        presence.onChange(this.bindSafely("presenceChanged"));
        sim.onChange(this.bindSafely("simChanged"));
        this.simChanged();
        accounts.onChange(this.bindSafely("resetGal"));
    },

    // The contact list is the fit child of this FittableRows. On webOS the
    // card is given its real size a frame or two after first paint, so this
    // bar's first reflow can fit the list to a smaller, interim height; the
    // DataList then lays out only a row or two and never grows on its own,
    // as nothing reflows the bar again once the card has settled. Watch the
    // bar's height briefly after render and re-fit whenever it changes, until
    // it settles: resize() reflows the FittableRows (recomputing the list's
    // height) and the DataList then relays out its rows to match. This is the
    // same path a window resize takes - the thing that otherwise eventually
    // corrects it - so it needs no absolute positioning, which would take the
    // list out of flow and break the GAL box and footer below it.
    rendered: kind.inherit(function (sup) {
        return function () {
            sup.apply(this, arguments);
            this.refitTries = 0;
            this.refitStable = 0;
            this.refitHeight = -1;
            this.refitList();
        };
    }),
    refitList: function () {
        if (this.destroyed || !this.hasNode()) {
            return;
        }
        var height = this.getBounds().height;
        if (height > 0 && height !== this.refitHeight) {
            this.refitHeight = height;
            this.refitStable = 0;
            this.resize();
        } else if (height > 0) {
            this.refitStable++;
        }
        // Keep looking while the card is still being sized: its open can take
        // a few hundred ms. Stop once the height has held for two checks, or
        // after a couple of seconds, so this is a one-off at startup.
        if (this.refitStable < 2 && ++this.refitTries < 20) {
            this.startJob("refitList", this.bindSafely("refitList"), 100);
        }
    },

    // --- the filter: which contacts to show (util/reach.js) ---

    // The label of a filter, translated: "Everyone", "Phone number",
    // "WhatsApp", ...
    reachLabel: function (inFilter) {
        if (!inFilter) {
            return $L("Everyone");
        }
        if (inFilter === reach.PHONE) {
            return $L("Phone number");
        }
        if (inFilter === reach.EMAIL) {
            return $L("Email");
        }
        var label = reach.label(inFilter);
        return $L(label);
    },
    // The legacy menu: everyone, phone, email and the messaging services the
    // contacts on this tab have, each with how many.
    filterTap: function () {
        var collection = this.$.allContactsList.collection, rect = this.$.inputSearchStretch.filterRect(),
            choices = reach.choices(collection.tabPersons(), collection.reach), chosen = 0;
        if (!rect) {
            return true;
        }
        var labels = choices.map(function (inChoice, inIndex) {
            if (inChoice.filter === (collection.reach || "")) {
                chosen = inIndex;
            }
            return this.reachLabel(inChoice.filter) + (inChoice.filter ? " (" + inChoice.count + ")" : "");
        }, this);
        LegacySelect.openMenu(rect, labels, chosen, this.bindSafely(function (inIndex) {
            this.setReach(choices[inIndex].filter);
        }));
        return true;
    },
    clearReachTap: function () {
        this.setReach("");
        return true;
    },
    //* Shows only the contacts reachable as inFilter says; "" shows everyone.
    setReach: function (inFilter) {
        this.$.allContactsList.collection.set("reach", inFilter || "");
        this.showReach();
    },
    // The button blue and the chip under the search while a filter is on
    // (not on Favorites, which has no search and is not filtered).
    showReach: function () {
        var collection = this.$.allContactsList.collection, on = !!collection.reach,
            shown = on && !collection.favorites, chip = this.$.reachChip;
        this.$.inputSearchStretch.set("filtered", on);
        this.$.reachChipLabel.set("content", on ? this.reachLabel(collection.reach) : "");
        if (chip.showing !== shown) {
            chip.set("showing", shown);
            this.resize();
        }
    },

    // --- global address lookup ---

    // Typing searches the directory automatically, a short moment after the
    // last keystroke (resetGal schedules it), so there is no button to tap.
    searchTextChanged: function () {
        this.resetGal();
    },
    // A new search, another tab or other accounts: earlier results, and any
    // search still pending or in flight, are dropped, then - if a searchable
    // query remains - a fresh search is scheduled. So returning to All, or an
    // account appearing, searches the current text without another keystroke.
    resetGal: function () {
        gal.cancel();
        this.stopJob("galSearch");
        this.galResults = [];
        this.$.galList.destroyClientControls();
        this.$.galScroller.set("showing", false);
        this.$.galMessage.set("content", "");
        this.$.galMessage.set("showing", false);
        this.$.galSpinner.set("showing", false);
        this.$.galBox.set("showing", !!(this.searchText || "").trim() && !this.$.allContactsList.collection.favorites &&
            !this.$.allContactsList.collection.sim &&
            gal.available());
        this.layoutGal();
        this.scheduleGalSearch();
    },
    // Ask the accounts once typing pauses (GAL_SEARCH_DELAY) and the query is
    // worth a request (GAL_MIN_QUERY). startJob replaces any job still
    // pending for an earlier query, so only the latest keystroke searches;
    // resetGal's stopJob/gal.cancel drop a pending or in-flight one outright.
    scheduleGalSearch: function () {
        var query = (this.searchText || "").trim();
        if (!this.$.galBox.showing || query.length < GAL_MIN_QUERY) {
            return;
        }
        this.startJob("galSearch", this.bindSafely(function () {
            this.$.galSpinner.set("showing", true);
            gal.search(query, this.bindSafely("showGal"));
        }), GAL_SEARCH_DELAY);
    },
    showGal: function (inAnswer) {
        var list = this.$.galList, message = galRules.message(inAnswer.results.length);
        this.galResults = inAnswer.results;
        this.$.galSpinner.set("showing", false);
        list.destroyClientControls();
        inAnswer.results.forEach(function (inResult, inIndex) {
            list.createComponent({classes: "gal-item", content: galRules.displayName(inResult), galIndex: inIndex}, {owner: this});
        }, this);
        list.render();
        this.$.galScroller.set("showing", inAnswer.results.length > 0);
        this.$.galScroller.scrollToTop();
        this.$.galMessage.set("content", message === "none" ? $L("No search results found") :
            message === "tooMany" ? $L("Over 100 results found. Please narrow your search query.") : "");
        this.$.galMessage.set("showing", !!message);
        this.resize();
    },
    // A result opens in the details as a contact of no account: it can be
    // added to the contacts, not changed.
    galResultTap: function (inSender, inEvent) {
        var row = inEvent.originator, result;
        while (row && row !== inSender && row.galIndex === undefined) {
            row = row.parent;
        }
        result = row && this.galResults[row.galIndex];
        if (!result) {
            return true;
        }
        this.$.galList.getClientControls().forEach(function (inRow) {
            inRow.addRemoveClass("selected", inRow === row);
        });
        this.$.allContactsList.deselectAll();
        var record = galRules.person(result);
        record.gal = true;
        record.galContact = galRules.contact(result);
        this.doSelected({person: new PersonModel(record)});
        return true;
    },

    // The SIM's contacts changed, or the SIM accounts: the tab shows only
    // with a SIM account, and the rows' badges and the SIM tab follow.
    simChanged: function () {
        var collection = this.$.allContactsList.collection;
        this.$[2].set("showing", sim.available());
        if (collection.sim && !sim.available()) {
            this.$[0].setActive(true);
            return;
        }
        if (collection.sim) {
            collection.refilter();
            this.updateMessage();
        } else if (this.$.allContactsList.hasNode()) {
            this.$.allContactsList.refresh();
        }
    },

    // The rows show IM status: draw them again when it changes.
    presenceChanged: function () {
        if (this.$.allContactsList.hasNode()) {
            this.$.allContactsList.refresh();
        }
    },

    refilter: function () {
        this.loaded = true;   // the persons have been fetched at least once
        this.$.allContactsList.collection.refilter();
        this.updateMessage();
    },

    updateMessage: function () {
        var collection = this.$.allContactsList.collection, message = "";
        if (this.loaded && collection.length === 0) {
            if ((collection.searchText || "").trim()) {
                message = $L("No search results found");
            } else if (collection.reach && !collection.favorites) {
                message = $L("No matching contacts");
            } else if (collection.favorites) {
                message = $L("No favorites yet");
            } else if (collection.sim) {
                message = $L("No contacts on the SIM");
            } else {
                message = $L("No contacts yet. Tap + to add one.");
            }
        }
        var changed = this.$.message.get("content") !== message || this.$.message.get("showing") !== !!message;
        this.$.message.set("content", message);
        this.$.message.set("showing", !!message);
        this.layoutGal(changed);
    },
    // With no match in the list, the global address lookup goes right
    // under the message, not under an empty list.
    // inMessageChanged false: the message is as it was. Then the bar is only
    // resized if the list is shown or hidden: a resize makes the list lay
    // out its rows again from estimated page sizes, which moved it by a few
    // rows on every refetch of the persons.
    layoutGal: function (inMessageChanged) {
        var list = this.$.allContactsList, hide = this.$.galBox.showing && list.collection.length === 0,
            changed = inMessageChanged !== false;
        if (list.showing === hide) {
            list.set("showing", !hide);
            if (!hide) {
                list.refresh();
            }
            changed = true;
        }
        if (changed) {
            this.resize();
        }
    },

    addContactTap: function () {
        this.doAddContact();
        return true;
    },

    addFavoriteTap: function () {
        this.doAddFavorite();
        return true;
    },

    selectPerson: function (inSender, inEvent) {
        if (!inSender.selected()) {
            inSender.select(inEvent.index);
        }

        this.doSelected({person: inSender.selected()});
    },

    alterSearch: function (newSearchText) {
        this.$.inputSearchStretch.set('value', newSearchText);
        this.$.inputSearchStretch.blur();

        this.$[0].setActive(true);   // tab
        this.$.allContactsList.collection.set('sim', false);
        this.$.allContactsList.collection.set('favorites', false);
    },
    
    goBack: function (inSender, inEvent) {
        this.$.inputSearchStretch.set('value', '');
        this.$.inputSearchStretch.blur();

        this.$[0].setActive(true);   // tab
        this.$.allContactsList.collection.set('sim', false);
        this.$.allContactsList.collection.set('favorites', false);
    }
    
});
