// reach.js - how a person can be reached - LuneOS Contacts app
//
// The list's filter ("Show only the contacts I can reach on WhatsApp"): a
// person can be reached by phone when it has a phone number, by email when
// it has an email address, and on a messaging service when it has an IM
// address of that service's type. Each messaging connector gives its
// contacts IM addresses of its own type (type_whatsapp, type_discord, ...),
// and the person record has them all, so no other record is read.
//
// Filters are "" (everyone), "phone", "email" or an IM type ("type_discord").
//
// Pure module: no Enyo, so it is unit tested under Node.

var labels = require('./labels');

var PHONE = "phone", EMAIL = "email";

function hasValue(inList) {
	return Array.isArray(inList) && inList.some(function(inE) {
		return !!inE && typeof inE.value === "string" && !!inE.value.trim();
	});
}

//* The IM types a person record has an address of, once each, in order.
function imTypes(inPerson) {
	var out = [];
	((inPerson && Array.isArray(inPerson.ims)) ? inPerson.ims : []).forEach(function(inIm) {
		if (inIm && typeof inIm.type === "string" && inIm.type && typeof inIm.value === "string" &&
				inIm.value.trim() && out.indexOf(inIm.type) < 0) {
			out.push(inIm.type);
		}
	});
	return out;
}

//* Whether a person record (its attributes) can be reached as inFilter says.
function matches(inPerson, inFilter) {
	if (!inFilter) {
		return true;
	}
	if (inFilter === PHONE) {
		return hasValue(inPerson && inPerson.phoneNumbers);
	}
	if (inFilter === EMAIL) {
		return hasValue(inPerson && inPerson.emails);
	}
	return imTypes(inPerson).indexOf(inFilter) >= 0;
}

//* The (English) label of a filter; the views translate it.
function label(inFilter) {
	if (!inFilter) {
		return "Everyone";
	}
	if (inFilter === PHONE) {
		return "Phone number";
	}
	if (inFilter === EMAIL) {
		return "Email";
	}
	return labels.label("ims", inFilter);
}

/**
	The filters worth offering for inPersons (person attributes):
	[{filter, label, count}], everyone first, then phone and email, then
	every messaging service the persons have, the most used first (then by
	label). Phone and email are left out when no one has one; inKeep (the
	filter in use) is always offered, so it can be seen and changed.
*/
function choices(inPersons, inKeep) {
	var phone = 0, email = 0, ims = {}, all = Array.isArray(inPersons) ? inPersons : [];
	all.forEach(function(inP) {
		if (matches(inP, PHONE)) {
			phone++;
		}
		if (matches(inP, EMAIL)) {
			email++;
		}
		imTypes(inP).forEach(function(inType) {
			ims[inType] = (ims[inType] || 0) + 1;
		});
	});
	if (inKeep && inKeep !== PHONE && inKeep !== EMAIL && !ims[inKeep]) {
		ims[inKeep] = 0;
	}
	var out = [{filter: "", label: label(""), count: all.length}];
	if (phone || inKeep === PHONE) {
		out.push({filter: PHONE, label: label(PHONE), count: phone});
	}
	if (email || inKeep === EMAIL) {
		out.push({filter: EMAIL, label: label(EMAIL), count: email});
	}
	Object.keys(ims).map(function(inType) {
		return {filter: inType, label: label(inType), count: ims[inType]};
	}).sort(function(a, b) {
		return b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
	}).forEach(function(inC) {
		out.push(inC);
	});
	return out;
}

module.exports = {PHONE: PHONE, EMAIL: EMAIL, imTypes: imTypes, matches: matches, label: label, choices: choices};
