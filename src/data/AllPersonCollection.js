// AllPersonCollection.js for LuneOS Contacts app
// Copyright © 2016 P. Douglas Reeder <reeder.29@gmail.com> under the MIT License

var
    kind = require('enyo/kind'),
    Collection = require('enyo/Collection'),
    PersonModel = require('./PersonModel'),
    prefs = require('./prefs'),
    names = require('../util/names'),
    search = require('../util/search'),
    reach = require('../util/reach'),
    sim = require('./sim');


/* For Enyo 2.4, we use the strategy of loading all records into
 * GlobalPersonCollection, and manually filtering into a source-less Collection
 * for each DataList.
 * When Enyo 2.5 is released, we can do essentially the same thing using enyo.ProgressiveFilter
 */
module.exports = kind({
    name: "AllPersonCollection",
    kind: Collection,
    model: PersonModel,
    dbKind: "com.palm.person:1",
    published: {
        globalPersonCollection: null,
        favorites: false,
        searchText: "",
        excludeId: "",   // a person left out (the one a picker links to)
        nonFavorites: false,  // only persons that are not favourites (Add Favorite)
        sim: false,           // only persons with a contact on a SIM (the SIM tab)
        reach: ""             // only persons reachable so (util/reach.js: "phone", "type_discord", ...)
    },
    dividers: null,
    filter: null,   // what the last refilter() selected by

    favoritesChanged: function () {
        this.refilter.apply(this, arguments);
    },
    simChanged: function () {
        this.refilter.apply(this, arguments);
    },
    searchTextChanged: function () {
        this.refilter.apply(this, arguments);
    },
    reachChanged: function () {
        this.refilter.apply(this, arguments);
    },
    // Whether a person belongs on the tab (Favorites, SIM) and is not left
    // out: what the search and the reach filter then narrow.
    onTab: function (inItem) {
        if (this.favorites && !inItem.get("favorite")) {
            return false;
        }
        if (this.sim && !sim.has(inItem.attributes)) {
            return false;
        }
        if (this.nonFavorites && inItem.get("favorite")) {
            return false;
        }
        return !(this.excludeId && inItem.get("_id") === this.excludeId);
    },
    //* The attributes of the persons on the tab, searched or not: what the
    //* reach filter's choices are counted over.
    tabPersons: function () {
        var self = this;
        return this.globalPersonCollection ? this.globalPersonCollection.filter(function (inItem) {
            return self.onTab(inItem);
        }).map(function (inItem) {
            return inItem.attributes;
        }) : [];
    },
    /**
        Fills the collection again from the global one. The persons are
        refetched whenever one changes (the db8 watch: a sync, the linker),
        often every few seconds on a device, so the rows are swapped in one
        go, with a single "reset": emptying first collapsed the list's scroll
        area and put it back at the top. Emits "filterChange" when the search,
        the reach filter, the tab or the exclusions differ from the last
        time, so a list starts at the top only for a new filter.
    */
    refilter: function () {
        // Favorites has no search field (as the legacy app), so it lists all
        // of them whatever All is searching for or filtering by.
        var favorites = this.favorites, self = this,
            searchText = favorites ? "" : this.searchText || "",
            reachBy = favorites ? "" : this.reach || "",
            filter = JSON.stringify([favorites, this.sim, this.nonFavorites, this.excludeId, searchText, reachBy]),
            filterChanged = filter !== this.filter;
        this.filter = filter;
        if (!this.globalPersonCollection) {
            this.empty();
            return;
        }
        var found = this.globalPersonCollection.filter(function (item) {
            return self.onTab(item) && reach.matches(item.attributes, reachBy) &&
                search.matches(item.get("allSearchTerms"), item.get("searchDigits"), searchText);
        });
        // Which rows start a divider (the legacy list's letter dividers): by
        // the model's euid, as models are shared with the other lists.
        var dividers = {}, last = null, order = prefs.get("listSortOrder");
        found.forEach(function (item) {
            var text = names.dividerText(item.attributes, order);
            if (text !== last) {
                dividers[item.euid] = text;
                last = text;
            }
        });
        this.dividers = dividers;
        this.empty(found);
        if (filterChanged) {
            this.emit("filterChange", {collection: this});
        }
    }
});
