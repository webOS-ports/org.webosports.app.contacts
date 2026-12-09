// AllPersonCollection.js for LuneOS Contacts app
// Copyright © 2016 P. Douglas Reeder <reeder.29@gmail.com> under the MIT License

var
    kind = require('enyo/kind'),
    Collection = require('enyo/Collection'),
    PersonModel = require('./PersonModel'),
    prefs = require('./prefs'),
    names = require('../util/names'),
    search = require('../util/search'),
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
        sim: false            // only persons with a contact on a SIM (the SIM tab)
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
    /**
        Fills the collection again from the global one. The persons are
        refetched whenever one changes (the db8 watch: a sync, the linker),
        often every few seconds on a device, so the rows are swapped in one
        go, with a single "reset": emptying first collapsed the list's scroll
        area and put it back at the top. Emits "filterChange" when the search,
        tab or exclusions differ from the last time, so a list starts at the
        top only for a new filter.
    */
    refilter: function () {
        // Favorites has no search field (as the legacy app), so it lists all
        // of them whatever All is searching for.
        var favorites = this.favorites, simOnly = this.sim, nonFavorites = this.nonFavorites, excludeId = this.excludeId,
            searchText = favorites ? "" : this.searchText || "",
            filter = JSON.stringify([favorites, simOnly, nonFavorites, excludeId, searchText]),
            filterChanged = filter !== this.filter;
        this.filter = filter;
        if (!this.globalPersonCollection) {
            this.empty();
            return;
        }
        var found = this.globalPersonCollection.filter(function (item) {
            if (favorites && !item.get("favorite")) {
                return false;
            }
            if (simOnly && !sim.has(item.attributes)) {
                return false;
            }
            if (nonFavorites && item.get("favorite")) {
                return false;
            }
            if (excludeId && item.get("_id") === excludeId) {
                return false;
            }
            return search.matches(item.get("allSearchTerms"), item.get("searchDigits"), searchText);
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
